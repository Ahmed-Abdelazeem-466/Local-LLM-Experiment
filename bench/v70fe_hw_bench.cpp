#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif

#include <arm_neon.h>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <stdint.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <thread>
#include <unistd.h>
#include <vector>
#include <vulkan/vulkan.h>

#include "shaders_spv.h"

using Clock = std::chrono::high_resolution_clock;

static double elapsed_sec(Clock::time_point a, Clock::time_point b) {
    return std::chrono::duration<double>(b - a).count();
}

static void pin_thread_to_cpu(int cpu_id) {
    cpu_set_t cpuset;
    CPU_ZERO(&cpuset);
    CPU_SET(cpu_id, &cpuset);
    sched_setaffinity(0, sizeof(cpu_set_t), &cpuset);
}

// Fast pseudo-random fill so F2FS/ZRAM cannot compress zero pages
static void fill_prng(void* buf, size_t bytes, uint64_t seed = 0x9E3779B97F4A7C15ULL) {
    uint64_t* p = reinterpret_cast<uint64_t*>(buf);
    size_t n = bytes / 8;
    uint64_t x = seed;
    for (size_t i = 0; i < n; ++i) {
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        p[i] = x * 0x2545F4914F6CDD1DULL;
    }
}

struct UfsResults {
    double write_mb_s = 0;
    double seq_read_mb_s = 0;
    double moe_scatter_mb_s = 0;
    bool used_odirect = false;
};

static UfsResults bench_ufs_storage(const char* filepath) {
    UfsResults res{};
    const size_t total_bytes = 1024ULL * 1024ULL * 1024ULL; // 1.0 GiB
    const size_t chunk_bytes = 4ULL * 1024ULL * 1024ULL;    // 4 MiB aligned

    void* aligned_buf = nullptr;
    if (posix_memalign(&aligned_buf, 4096, chunk_bytes) != 0 || !aligned_buf) {
        printf("  [!] posix_memalign failed\n");
        return res;
    }
    fill_prng(aligned_buf, chunk_bytes);

    // 1. Write 1.0 GiB test weight file + fsync
    int wfd = open(filepath, O_CREAT | O_WRONLY | O_TRUNC, 0600);
    if (wfd < 0) {
        perror("  [!] open for write failed");
        free(aligned_buf);
        return res;
    }

    auto t0 = Clock::now();
    size_t chunks = total_bytes / chunk_bytes;
    for (size_t i = 0; i < chunks; ++i) {
        reinterpret_cast<uint64_t*>(aligned_buf)[0] = i ^ 0xA5A5A5A5ULL;
        ssize_t w = write(wfd, aligned_buf, chunk_bytes);
        if (w != (ssize_t)chunk_bytes) {
            perror("  [!] write failed");
            close(wfd);
            unlink(filepath);
            free(aligned_buf);
            return res;
        }
    }
    fsync(wfd);
    auto t1 = Clock::now();
    res.write_mb_s = (total_bytes / (1024.0 * 1024.0)) / elapsed_sec(t0, t1);
    posix_fadvise(wfd, 0, total_bytes, POSIX_FADV_DONTNEED);
    close(wfd);

    // 2. Sequential Cold Read (try O_DIRECT first to bypass page cache completely)
    int rfd = open(filepath, O_RDONLY | O_DIRECT);
    if (rfd >= 0) {
        ssize_t test_r = pread(rfd, aligned_buf, 4096, 0);
        if (test_r == 4096) {
            res.used_odirect = true;
        } else {
            close(rfd);
            rfd = -1;
        }
    }
    if (rfd < 0) {
        rfd = open(filepath, O_RDONLY);
        posix_fadvise(rfd, 0, total_bytes, POSIX_FADV_DONTNEED);
    }

    volatile uint64_t sink = 0;
    auto r0 = Clock::now();
    for (size_t i = 0; i < chunks; ++i) {
        ssize_t r = pread(rfd, aligned_buf, chunk_bytes, i * chunk_bytes);
        if (r <= 0) break;
        sink ^= reinterpret_cast<uint64_t*>(aligned_buf)[0];
    }
    auto r1 = Clock::now();
    res.seq_read_mb_s = (total_bytes / (1024.0 * 1024.0)) / elapsed_sec(r0, r1);

    // 3. MoE Scattered Expert Streaming Read (256 scattered 2 MiB expert slices = 512 MiB)
    if (!res.used_odirect) {
        posix_fadvise(rfd, 0, total_bytes, POSIX_FADV_DONTNEED);
    }
    const size_t expert_slice = 2ULL * 1024ULL * 1024ULL; // 2 MiB per activated expert slice
    const size_t total_slices = total_bytes / expert_slice; // 512 possible positions
    const size_t read_slices = 256;                         // Read 256 scattered slices (512 MiB)

    auto m0 = Clock::now();
    for (size_t i = 0; i < read_slices; ++i) {
        // Pseudo-random permutation across the 512 expert slots
        size_t slot = ((i * 173) + 37) % total_slices;
        ssize_t r = pread(rfd, aligned_buf, expert_slice, slot * expert_slice);
        if (r <= 0) break;
        sink ^= reinterpret_cast<uint64_t*>(aligned_buf)[16];
    }
    auto m1 = Clock::now();
    res.moe_scatter_mb_s = ((read_slices * expert_slice) / (1024.0 * 1024.0)) / elapsed_sec(m0, m1);

    // 4. Multi-threaded QD=4 MoE Scattered Read (saturating UFS 3.1 Command Queue)
    auto mq0 = Clock::now();
    {
        std::vector<std::thread> qth;
        for (int t = 0; t < 4; ++t) {
            qth.emplace_back([&, t]() {
                void* tbuf = nullptr;
                posix_memalign(&tbuf, 4096, expert_slice);
                uint64_t lsink = 0;
                for (size_t i = t; i < read_slices; i += 4) {
                    size_t slot = ((i * 173) + 37) % total_slices;
                    ssize_t r = pread(rfd, tbuf, expert_slice, slot * expert_slice);
                    if (r > 0) lsink ^= reinterpret_cast<uint64_t*>(tbuf)[0];
                }
                if (lsink == 1) printf("!");
                free(tbuf);
            });
        }
        for (auto& x : qth) x.join();
    }
    auto mq1 = Clock::now();
    double qd4_mb_s = ((read_slices * expert_slice) / (1024.0 * 1024.0)) / elapsed_sec(mq0, mq1);
    printf("  MoE Scattered (QD=4) : %7.1f MB/s  (%.2f GB/s with 4-thread UFS command queue)\n", qd4_mb_s, qd4_mb_s / 1000.0);
    if (qd4_mb_s > res.moe_scatter_mb_s) res.moe_scatter_mb_s = qd4_mb_s;

    if (sink == 0x123456789ULL) printf("%llu", (unsigned long long)sink);
    close(rfd);
    unlink(filepath);
    free(aligned_buf);
    return res;
}

// ================= RAM BANDWIDTH =================
static double bench_ram_bandwidth(const std::vector<int>& cpus) {
    const size_t buf_bytes = 256ULL * 1024ULL * 1024ULL; // 256 MiB
    void* buf = nullptr;
    posix_memalign(&buf, 64, buf_bytes);
    fill_prng(buf, buf_bytes);

    const int iters = 16; // 16 * 256 MiB = 4 GiB total read
    int num_threads = (int)cpus.size();
    size_t chunk_per_thread = (buf_bytes / num_threads) & ~63ULL;

    auto worker = [&](int tid, uint64_t* out_sink) {
        pin_thread_to_cpu(cpus[tid]);
        const uint8_t* start = reinterpret_cast<const uint8_t*>(buf) + tid * chunk_per_thread;
        uint32x4_t acc0 = vdupq_n_u32(0);
        uint32x4_t acc1 = vdupq_n_u32(0);
        uint32x4_t acc2 = vdupq_n_u32(0);
        uint32x4_t acc3 = vdupq_n_u32(0);
        for (int it = 0; it < iters; ++it) {
            const uint32_t* p = reinterpret_cast<const uint32_t*>(start);
            size_t n64 = chunk_per_thread / 64;
            for (size_t i = 0; i < n64; ++i) {
                acc0 = veorq_u32(acc0, vld1q_u32(p + 0));
                acc1 = veorq_u32(acc1, vld1q_u32(p + 4));
                acc2 = veorq_u32(acc2, vld1q_u32(p + 8));
                acc3 = veorq_u32(acc3, vld1q_u32(p + 12));
                p += 16;
            }
        }
        acc0 = veorq_u32(veorq_u32(acc0, acc1), veorq_u32(acc2, acc3));
        *out_sink = vgetq_lane_u32(acc0, 0) ^ vgetq_lane_u32(acc0, 2);
    };

    // Warmup
    {
        std::vector<std::thread> th;
        std::vector<uint64_t> sinks(num_threads);
        for (int t = 0; t < num_threads; ++t) th.emplace_back(worker, t, &sinks[t]);
        for (auto& x : th) x.join();
    }

    auto t0 = Clock::now();
    std::vector<std::thread> th;
    std::vector<uint64_t> sinks(num_threads);
    for (int t = 0; t < num_threads; ++t) th.emplace_back(worker, t, &sinks[t]);
    for (auto& x : th) x.join();
    auto t1 = Clock::now();

    volatile uint64_t s = 0;
    for (auto v : sinks) s ^= v;
    if (s == 0xdeadbeefULL) printf("%llu", (unsigned long long)s);

    free(buf);
    double total_gb = ((double)chunk_per_thread * num_threads * iters) / (1024.0 * 1024.0 * 1024.0);
    return total_gb / elapsed_sec(t0, t1); // GiB/s (or use 1e9 for GB/s -> let's report GB/s = 1e9 for clean comparison with memory specs!)
}

// ================= CPU QUANTIZED LLM GEMV (Q4_0 & Q8_0 DotProd) =================
// Exact llama.cpp Q4_0 + Q8_0 dot product kernel on ARMv8.2 asimddp:
// Weights in Q4_0 (16 bytes nibbles + 2-byte scale per 32 weights = 18 bytes / 32 weights)
// Activations quantized on-the-fly to Q8_0 (32 int8 + float scale)
struct CpuLlmResults {
    double q4_gemv_gb_s = 0; // Effective weight GB/s (1e9)
    double q8_gemv_gb_s = 0;
    double q8_gemm_gops = 0; // Prompt prefill INT8 GOPS
};

static CpuLlmResults bench_cpu_llm_kernels(const std::vector<int>& cpus) {
    CpuLlmResults res{};
    const int K = 4096;
    const int blocks_per_row = K / 32; // 128 blocks

    // 1. Out-of-cache Q4_0 x Q8_0 GEMV: N = 65536 rows -> 65536 * 128 * 16B = 134.2 MB packed + 16.7 MB scales = 151 MB!
    const int N_q4 = 65536;
    const size_t q4_bytes = (size_t)N_q4 * blocks_per_row * 16;
    const size_t sc_bytes = (size_t)N_q4 * blocks_per_row * sizeof(uint16_t);

    uint8_t* w_q4 = nullptr;
    __fp16* w_sc = nullptr;
    int8_t* x_q8 = nullptr;
    float* x_sc = nullptr;
    float* y_out = nullptr;

    posix_memalign((void**)&w_q4, 64, q4_bytes);
    posix_memalign((void**)&w_sc, 64, sc_bytes);
    posix_memalign((void**)&x_q8, 64, K);
    posix_memalign((void**)&x_sc, 64, blocks_per_row * sizeof(float));
    posix_memalign((void**)&y_out, 64, N_q4 * sizeof(float));

    fill_prng(w_q4, q4_bytes, 0x12345ULL);
    for (size_t i = 0; i < (size_t)N_q4 * blocks_per_row; ++i) w_sc[i] = (__fp16)0.01f;
    for (int i = 0; i < K; ++i) x_q8[i] = (int8_t)((i % 31) - 15);
    for (int i = 0; i < blocks_per_row; ++i) x_sc[i] = 0.02f;

    int nth = (int)cpus.size();
    const int q4_iters = 8;

    auto q4_worker = [&](int tid) {
        pin_thread_to_cpu(cpus[tid]);
        int r0 = (N_q4 * tid) / nth;
        int r1 = (N_q4 * (tid + 1)) / nth;
        const uint8x16_t mask_low = vdupq_n_u8(0x0F);
        const int8x16_t offset_8 = vdupq_n_s8(8);

        for (int it = 0; it < q4_iters; ++it) {
            for (int r = r0; r < r1; ++r) {
                const uint8_t* wp = w_q4 + (size_t)r * blocks_per_row * 16;
                const __fp16* sp = w_sc + (size_t)r * blocks_per_row;
                float row_sum = 0.0f;

                for (int b = 0; b < blocks_per_row; b += 2) {
                    // Unpack two 32-weight Q4_0 blocks & use ARMv8.2 vdotq_s32!
                    uint8x16_t raw0 = vld1q_u8(wp + (b + 0) * 16);
                    uint8x16_t raw1 = vld1q_u8(wp + (b + 1) * 16);

                    int8x16_t lo0 = vsubq_s8(vreinterpretq_s8_u8(vandq_u8(raw0, mask_low)), offset_8);
                    int8x16_t hi0 = vsubq_s8(vreinterpretq_s8_u8(vshrq_n_u8(raw0, 4)), offset_8);
                    int8x16_t lo1 = vsubq_s8(vreinterpretq_s8_u8(vandq_u8(raw1, mask_low)), offset_8);
                    int8x16_t hi1 = vsubq_s8(vreinterpretq_s8_u8(vshrq_n_u8(raw1, 4)), offset_8);

                    int8x16_t x0_lo = vld1q_s8(x_q8 + (b + 0) * 32 + 0);
                    int8x16_t x0_hi = vld1q_s8(x_q8 + (b + 0) * 32 + 16);
                    int8x16_t x1_lo = vld1q_s8(x_q8 + (b + 1) * 32 + 0);
                    int8x16_t x1_hi = vld1q_s8(x_q8 + (b + 1) * 32 + 16);

                    int32x4_t acc0 = vdotq_s32(vdupq_n_s32(0), lo0, x0_lo);
                    acc0 = vdotq_s32(acc0, hi0, x0_hi);

                    int32x4_t acc1 = vdotq_s32(vdupq_n_s32(0), lo1, x1_lo);
                    acc1 = vdotq_s32(acc1, hi1, x1_hi);

                    int32_t sum0 = vaddvq_s32(acc0);
                    int32_t sum1 = vaddvq_s32(acc1);

                    row_sum += (float)sum0 * ((float)sp[b + 0] * x_sc[b + 0])
                             + (float)sum1 * ((float)sp[b + 1] * x_sc[b + 1]);
                }
                y_out[r] = row_sum;
            }
        }
    };

    // Warmup 1 pass
    {
        std::vector<std::thread> th;
        for (int t = 0; t < nth; ++t) {
            th.emplace_back([&, t]() {
                pin_thread_to_cpu(cpus[t]);
                int r0 = (N_q4 * t) / nth;
                int r1 = (N_q4 * (t + 1)) / nth;
                volatile uint8_t s = 0;
                for (int r = r0; r < r1; r += 64) s ^= w_q4[(size_t)r * blocks_per_row * 16];
            });
        }
        for (auto& x : th) x.join();
    }

    auto t0 = Clock::now();
    {
        std::vector<std::thread> th;
        for (int t = 0; t < nth; ++t) th.emplace_back(q4_worker, t);
        for (auto& x : th) x.join();
    }
    auto t1 = Clock::now();
    double q4_total_bytes = (double)(q4_bytes + sc_bytes) * q4_iters;
    res.q4_gemv_gb_s = (q4_total_bytes / 1e9) / elapsed_sec(t0, t1);

    // 2. Out-of-cache Q8_0 x Q8_0 GEMV: N = 32768, K = 4096 -> 134.2 MB int8 + 8.4 MB scales = 142.6 MB
    const int N_q8 = 32768;
    int8_t* w_q8 = reinterpret_cast<int8_t*>(w_q4); // Reuse 134.2 MB allocation!
    const int q8_iters = 8;

    auto q8_worker = [&](int tid) {
        pin_thread_to_cpu(cpus[tid]);
        int r0 = (N_q8 * tid) / nth;
        int r1 = (N_q8 * (tid + 1)) / nth;

        for (int it = 0; it < q8_iters; ++it) {
            for (int r = r0; r < r1; ++r) {
                const int8_t* wp = w_q8 + (size_t)r * K;
                const __fp16* sp = w_sc + (size_t)r * blocks_per_row;
                float row_sum = 0.0f;

                for (int b = 0; b < blocks_per_row; b += 2) {
                    int8x16_t w00 = vld1q_s8(wp + (b + 0) * 32 + 0);
                    int8x16_t w01 = vld1q_s8(wp + (b + 0) * 32 + 16);
                    int8x16_t w10 = vld1q_s8(wp + (b + 1) * 32 + 0);
                    int8x16_t w11 = vld1q_s8(wp + (b + 1) * 32 + 16);

                    int8x16_t x00 = vld1q_s8(x_q8 + (b + 0) * 32 + 0);
                    int8x16_t x01 = vld1q_s8(x_q8 + (b + 0) * 32 + 16);
                    int8x16_t x10 = vld1q_s8(x_q8 + (b + 1) * 32 + 0);
                    int8x16_t x11 = vld1q_s8(x_q8 + (b + 1) * 32 + 16);

                    int32x4_t acc0 = vdotq_s32(vdupq_n_s32(0), w00, x00);
                    acc0 = vdotq_s32(acc0, w01, x01);
                    int32x4_t acc1 = vdotq_s32(vdupq_n_s32(0), w10, x10);
                    acc1 = vdotq_s32(acc1, w11, x11);

                    row_sum += (float)vaddvq_s32(acc0) * ((float)sp[b + 0] * x_sc[b + 0])
                             + (float)vaddvq_s32(acc1) * ((float)sp[b + 1] * x_sc[b + 1]);
                }
                y_out[r] = row_sum;
            }
        }
    };

    auto t2 = Clock::now();
    {
        std::vector<std::thread> th;
        for (int t = 0; t < nth; ++t) th.emplace_back(q8_worker, t);
        for (auto& x : th) x.join();
    }
    auto t3 = Clock::now();
    double q8_total_bytes = ((double)N_q8 * K + (double)N_q8 * blocks_per_row * 2.0) * q8_iters;
    res.q8_gemv_gb_s = (q8_total_bytes / 1e9) / elapsed_sec(t2, t3);

    // 3. Prompt Prefill Tiled INT8 DotProd GEMM: M = 64 tokens, N = 2048, K = 4096 (2 * 64 * 2048 * 4096 = 1.0737 GOPS/iter)
    const int M_pp = 64;
    const int N_pp = 2048;
    const int pp_iters = 16;
    int8_t* act_pp = nullptr;
    float* out_pp = nullptr;
    posix_memalign((void**)&act_pp, 64, (size_t)M_pp * K);
    posix_memalign((void**)&out_pp, 64, (size_t)M_pp * N_pp * sizeof(float));
    fill_prng(act_pp, (size_t)M_pp * K, 0x777ULL);

    auto pp_worker = [&](int tid) {
        pin_thread_to_cpu(cpus[tid]);
        int n0 = ((N_pp / 4) * tid) / nth * 4;
        int n1 = ((N_pp / 4) * (tid + 1)) / nth * 4;

        for (int it = 0; it < pp_iters; ++it) {
            for (int n = n0; n < n1; n += 4) {
                const int8_t* w0 = w_q8 + (size_t)(n + 0) * K;
                const int8_t* w1 = w_q8 + (size_t)(n + 1) * K;
                const int8_t* w2 = w_q8 + (size_t)(n + 2) * K;
                const int8_t* w3 = w_q8 + (size_t)(n + 3) * K;

                for (int m = 0; m < M_pp; m += 4) {
                    const int8_t* a0 = act_pp + (size_t)(m + 0) * K;
                    const int8_t* a1 = act_pp + (size_t)(m + 1) * K;
                    const int8_t* a2 = act_pp + (size_t)(m + 2) * K;
                    const int8_t* a3 = act_pp + (size_t)(m + 3) * K;

                    int32x4_t c00 = vdupq_n_s32(0), c01 = vdupq_n_s32(0), c02 = vdupq_n_s32(0), c03 = vdupq_n_s32(0);
                    int32x4_t c10 = vdupq_n_s32(0), c11 = vdupq_n_s32(0), c12 = vdupq_n_s32(0), c13 = vdupq_n_s32(0);
                    int32x4_t c20 = vdupq_n_s32(0), c21 = vdupq_n_s32(0), c22 = vdupq_n_s32(0), c23 = vdupq_n_s32(0);
                    int32x4_t c30 = vdupq_n_s32(0), c31 = vdupq_n_s32(0), c32 = vdupq_n_s32(0), c33 = vdupq_n_s32(0);

                    for (int k = 0; k < K; k += 16) {
                        int8x16_t vw0 = vld1q_s8(w0 + k);
                        int8x16_t vw1 = vld1q_s8(w1 + k);
                        int8x16_t vw2 = vld1q_s8(w2 + k);
                        int8x16_t vw3 = vld1q_s8(w3 + k);

                        int8x16_t va0 = vld1q_s8(a0 + k);
                        int8x16_t va1 = vld1q_s8(a1 + k);
                        int8x16_t va2 = vld1q_s8(a2 + k);
                        int8x16_t va3 = vld1q_s8(a3 + k);

                        c00 = vdotq_s32(c00, va0, vw0); c01 = vdotq_s32(c01, va0, vw1);
                        c02 = vdotq_s32(c02, va0, vw2); c03 = vdotq_s32(c03, va0, vw3);

                        c10 = vdotq_s32(c10, va1, vw0); c11 = vdotq_s32(c11, va1, vw1);
                        c12 = vdotq_s32(c12, va1, vw2); c13 = vdotq_s32(c13, va1, vw3);

                        c20 = vdotq_s32(c20, va2, vw0); c21 = vdotq_s32(c21, va2, vw1);
                        c22 = vdotq_s32(c22, va2, vw2); c23 = vdotq_s32(c23, va2, vw3);

                        c30 = vdotq_s32(c30, va3, vw0); c31 = vdotq_s32(c31, va3, vw1);
                        c32 = vdotq_s32(c32, va3, vw2); c33 = vdotq_s32(c33, va3, vw3);
                    }
                    out_pp[(m + 0) * N_pp + n + 0] = (float)vaddvq_s32(c00);
                    out_pp[(m + 0) * N_pp + n + 1] = (float)vaddvq_s32(c01);
                    out_pp[(m + 0) * N_pp + n + 2] = (float)vaddvq_s32(c02);
                    out_pp[(m + 0) * N_pp + n + 3] = (float)vaddvq_s32(c03);
                    out_pp[(m + 1) * N_pp + n + 0] = (float)vaddvq_s32(c10);
                    out_pp[(m + 2) * N_pp + n + 0] = (float)vaddvq_s32(c20);
                    out_pp[(m + 3) * N_pp + n + 0] = (float)vaddvq_s32(c30);
                }
            }
        }
    };

    auto t4 = Clock::now();
    {
        std::vector<std::thread> th;
        for (int t = 0; t < nth; ++t) th.emplace_back(pp_worker, t);
        for (auto& x : th) x.join();
    }
    auto t5 = Clock::now();
    double total_ops = 2.0 * M_pp * N_pp * K * pp_iters;
    res.q8_gemm_gops = (total_ops / 1e9) / elapsed_sec(t4, t5);

    free(act_pp);
    free(out_pp);
    free(w_q4);
    free(w_sc);
    free(x_q8);
    free(x_sc);
    free(y_out);
    return res;
}

// ================= MALI-G615 MC2 VULKAN 1.3 COMPUTE BENCHMARK =================
struct VulkanResults {
    bool ok = false;
    char gpu_name[256] = {0};
    double q4_gemv_gb_s = 0;   // Effective Q4_0 GEMV GB/s (1e9)
    double fp16_gemm_gflops = 0; // Tiled FP16 GEMM GFLOPS
};

#define VK_CHECK(call) do { \
    VkResult err = (call); \
    if (err != VK_SUCCESS) { \
        printf("  [!] Vulkan error %d at line %d\n", (int)err, __LINE__); \
        return res; \
    } \
} while (0)

struct VkBuf {
    VkBuffer buf = VK_NULL_HANDLE;
    VkDeviceMemory mem = VK_NULL_HANDLE;
    VkDeviceSize size = 0;
};

static uint32_t find_mem_type(const VkPhysicalDeviceMemoryProperties& mp, uint32_t typeBits, VkMemoryPropertyFlags req, VkMemoryPropertyFlags prefer) {
    for (uint32_t i = 0; i < mp.memoryTypeCount; ++i) {
        if ((typeBits & (1u << i)) && ((mp.memoryTypes[i].propertyFlags & prefer) == prefer)) {
            return i;
        }
    }
    for (uint32_t i = 0; i < mp.memoryTypeCount; ++i) {
        if ((typeBits & (1u << i)) && ((mp.memoryTypes[i].propertyFlags & req) == req)) {
            return i;
        }
    }
    return UINT32_MAX;
}

static bool create_filled_buffer(VkDevice dev, const VkPhysicalDeviceMemoryProperties& mp, VkDeviceSize size, VkBuf& out, uint64_t seed) {
    VkBufferCreateInfo bci{VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO};
    bci.size = size;
    bci.usage = VK_BUFFER_USAGE_STORAGE_BUFFER_BIT;
    bci.sharingMode = VK_SHARING_MODE_EXCLUSIVE;
    if (vkCreateBuffer(dev, &bci, nullptr, &out.buf) != VK_SUCCESS) return false;

    VkMemoryRequirements mr{};
    vkGetBufferMemoryRequirements(dev, out.buf, &mr);

    // On unified Mali memory, prefer DEVICE_LOCAL + HOST_VISIBLE + HOST_CACHED so GPU gets full cacheable speed
    uint32_t mt = find_mem_type(
        mp, mr.memoryTypeBits,
        VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT | VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT,
        VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT | VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_CACHED_BIT);

    if (mt == UINT32_MAX) return false;

    VkMemoryAllocateInfo mai{VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO};
    mai.allocationSize = mr.size;
    mai.memoryTypeIndex = mt;
    if (vkAllocateMemory(dev, &mai, nullptr, &out.mem) != VK_SUCCESS) return false;
    if (vkBindBufferMemory(dev, out.buf, out.mem, 0) != VK_SUCCESS) return false;

    void* ptr = nullptr;
    if (vkMapMemory(dev, out.mem, 0, mr.size, 0, &ptr) == VK_SUCCESS && ptr) {
        fill_prng(ptr, size, seed);
        VkMappedMemoryRange rng{VK_STRUCTURE_TYPE_MAPPED_MEMORY_RANGE};
        rng.memory = out.mem;
        rng.offset = 0;
        rng.size = VK_WHOLE_SIZE;
        vkFlushMappedMemoryRanges(dev, 1, &rng);
        vkUnmapMemory(dev, out.mem);
    }
    out.size = size;
    return true;
}

static void destroy_buf(VkDevice dev, VkBuf& b) {
    if (b.buf) vkDestroyBuffer(dev, b.buf, nullptr);
    if (b.mem) vkFreeMemory(dev, b.mem, nullptr);
    b = {};
}

static VulkanResults bench_vulkan_gpu() {
    VulkanResults res{};

    VkApplicationInfo app{VK_STRUCTURE_TYPE_APPLICATION_INFO};
    app.pApplicationName = "v70fe_hw_bench";
    app.apiVersion = VK_API_VERSION_1_3;

    VkInstanceCreateInfo ici{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};
    ici.pApplicationInfo = &app;

    VkInstance inst = VK_NULL_HANDLE;
    VK_CHECK(vkCreateInstance(&ici, nullptr, &inst));

    uint32_t gpuCount = 0;
    VK_CHECK(vkEnumeratePhysicalDevices(inst, &gpuCount, nullptr));
    if (gpuCount == 0) return res;
    std::vector<VkPhysicalDevice> gpus(gpuCount);
    VK_CHECK(vkEnumeratePhysicalDevices(inst, &gpuCount, gpus.data()));
    VkPhysicalDevice phys = gpus[0];

    VkPhysicalDeviceProperties props{};
    vkGetPhysicalDeviceProperties(phys, &props);
    snprintf(res.gpu_name, sizeof(res.gpu_name), "%s", props.deviceName);

    VkPhysicalDeviceMemoryProperties memProps{};
    vkGetPhysicalDeviceMemoryProperties(phys, &memProps);

    // Find compute queue family
    uint32_t qfCount = 0;
    vkGetPhysicalDeviceQueueFamilyProperties(phys, &qfCount, nullptr);
    std::vector<VkQueueFamilyProperties> qfs(qfCount);
    vkGetPhysicalDeviceQueueFamilyProperties(phys, &qfCount, qfs.data());
    uint32_t qFamily = UINT32_MAX;
    for (uint32_t i = 0; i < qfCount; ++i) {
        if (qfs[i].queueFlags & VK_QUEUE_COMPUTE_BIT) {
            qFamily = i;
            break;
        }
    }
    if (qFamily == UINT32_MAX) return res;

    float qPrio = 1.0f;
    VkDeviceQueueCreateInfo qci{VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO};
    qci.queueFamilyIndex = qFamily;
    qci.queueCount = 1;
    qci.pQueuePriorities = &qPrio;

    VkPhysicalDeviceVulkan12Features f12{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_2_FEATURES};
    f12.shaderFloat16 = VK_TRUE;
    f12.shaderInt8 = VK_TRUE;
    f12.storageBuffer8BitAccess = VK_TRUE;

    VkPhysicalDeviceVulkan11Features f11{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_1_FEATURES};
    f11.pNext = &f12;
    f11.storageBuffer16BitAccess = VK_TRUE;

    VkDeviceCreateInfo dci{VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO};
    dci.pNext = &f11;
    dci.queueCreateInfoCount = 1;
    dci.pQueueCreateInfos = &qci;

    VkDevice dev = VK_NULL_HANDLE;
    VK_CHECK(vkCreateDevice(phys, &dci, nullptr, &dev));

    VkQueue queue = VK_NULL_HANDLE;
    vkGetDeviceQueue(dev, qFamily, 0, &queue);

    VkCommandPoolCreateInfo cpci{VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO};
    cpci.queueFamilyIndex = qFamily;
    cpci.flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT;
    VkCommandPool cmdPool = VK_NULL_HANDLE;
    VK_CHECK(vkCreateCommandPool(dev, &cpci, nullptr, &cmdPool));

    VkCommandBufferAllocateInfo cbai{VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO};
    cbai.commandPool = cmdPool;
    cbai.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
    cbai.commandBufferCount = 1;
    VkCommandBuffer cmd = VK_NULL_HANDLE;
    VK_CHECK(vkAllocateCommandBuffers(dev, &cbai, &cmd));

    VkFenceCreateInfo fci{VK_STRUCTURE_TYPE_FENCE_CREATE_INFO};
    VkFence fence = VK_NULL_HANDLE;
    VK_CHECK(vkCreateFence(dev, &fci, nullptr, &fence));

    // ---- Test A: Q4_0 GEMV (N=65536, K=4096 -> 151 MB total weights+scales, out of GPU cache!) ----
    {
        const uint32_t N = 65536;
        const uint32_t K = 4096;
        const uint32_t blocks_per_row = K / 32; // 128

        VkBuf bW, bS, bX, bY;
        create_filled_buffer(dev, memProps, (VkDeviceSize)N * blocks_per_row * 16, bW, 0x111ULL);
        create_filled_buffer(dev, memProps, (VkDeviceSize)N * blocks_per_row * 2,  bS, 0x222ULL);
        create_filled_buffer(dev, memProps, (VkDeviceSize)K * 4,                   bX, 0x333ULL);
        create_filled_buffer(dev, memProps, (VkDeviceSize)N * 4,                   bY, 0x444ULL);

        // Fix fp16 scales so no NaNs
        void* pS = nullptr;
        if (vkMapMemory(dev, bS.mem, 0, bS.size, 0, &pS) == VK_SUCCESS) {
            __fp16* hp = reinterpret_cast<__fp16*>(pS);
            for (size_t i = 0; i < (size_t)N * blocks_per_row; ++i) hp[i] = (__fp16)0.01f;
            VkMappedMemoryRange rng{VK_STRUCTURE_TYPE_MAPPED_MEMORY_RANGE, nullptr, bS.mem, 0, VK_WHOLE_SIZE};
            vkFlushMappedMemoryRanges(dev, 1, &rng);
            vkUnmapMemory(dev, bS.mem);
        }

        VkDescriptorSetLayoutBinding bindings[4] = {};
        for (uint32_t i = 0; i < 4; ++i) {
            bindings[i].binding = i;
            bindings[i].descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
            bindings[i].descriptorCount = 1;
            bindings[i].stageFlags = VK_SHADER_STAGE_COMPUTE_BIT;
        }
        VkDescriptorSetLayoutCreateInfo dslci{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};
        dslci.bindingCount = 4;
        dslci.pBindings = bindings;
        VkDescriptorSetLayout dsl = VK_NULL_HANDLE;
        VK_CHECK(vkCreateDescriptorSetLayout(dev, &dslci, nullptr, &dsl));

        VkPushConstantRange pcr{VK_SHADER_STAGE_COMPUTE_BIT, 0, 8};
        VkPipelineLayoutCreateInfo plci{VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};
        plci.setLayoutCount = 1;
        plci.pSetLayouts = &dsl;
        plci.pushConstantRangeCount = 1;
        plci.pPushConstantRanges = &pcr;
        VkPipelineLayout pl = VK_NULL_HANDLE;
        VK_CHECK(vkCreatePipelineLayout(dev, &plci, nullptr, &pl));

        VkShaderModuleCreateInfo smci{VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};
        smci.codeSize = sizeof(gemv_q4_spv);
        smci.pCode = gemv_q4_spv;
        VkShaderModule sm = VK_NULL_HANDLE;
        VK_CHECK(vkCreateShaderModule(dev, &smci, nullptr, &sm));

        VkComputePipelineCreateInfo cpci_p{VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO};
        cpci_p.stage.sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
        cpci_p.stage.stage = VK_SHADER_STAGE_COMPUTE_BIT;
        cpci_p.stage.module = sm;
        cpci_p.stage.pName = "main";
        cpci_p.layout = pl;
        VkPipeline pipe = VK_NULL_HANDLE;
        VK_CHECK(vkCreateComputePipelines(dev, VK_NULL_HANDLE, 1, &cpci_p, nullptr, &pipe));

        VkDescriptorPoolSize dps{VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 4};
        VkDescriptorPoolCreateInfo dpci{VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO};
        dpci.maxSets = 1;
        dpci.poolSizeCount = 1;
        dpci.pPoolSizes = &dps;
        VkDescriptorPool dp = VK_NULL_HANDLE;
        VK_CHECK(vkCreateDescriptorPool(dev, &dpci, nullptr, &dp));

        VkDescriptorSetAllocateInfo dsai{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO};
        dsai.descriptorPool = dp;
        dsai.descriptorSetCount = 1;
        dsai.pSetLayouts = &dsl;
        VkDescriptorSet ds = VK_NULL_HANDLE;
        VK_CHECK(vkAllocateDescriptorSets(dev, &dsai, &ds));

        VkDescriptorBufferInfo dbis[4] = {
            {bW.buf, 0, bW.size}, {bS.buf, 0, bS.size}, {bX.buf, 0, bX.size}, {bY.buf, 0, bY.size}
        };
        VkWriteDescriptorSet wds[4] = {};
        for (int i = 0; i < 4; ++i) {
            wds[i].sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
            wds[i].dstSet = ds;
            wds[i].dstBinding = i;
            wds[i].descriptorCount = 1;
            wds[i].descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
            wds[i].pBufferInfo = &dbis[i];
        }
        vkUpdateDescriptorSets(dev, 4, wds, 0, nullptr);

        uint32_t pcs[2] = {N, blocks_per_row};

        auto record_and_run = [&](int dispatches) {
            vkResetCommandBuffer(cmd, 0);
            VkCommandBufferBeginInfo bi{VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO};
            bi.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
            vkBeginCommandBuffer(cmd, &bi);
            vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_COMPUTE, pipe);
            vkCmdBindDescriptorSets(cmd, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &ds, 0, nullptr);
            vkCmdPushConstants(cmd, pl, VK_SHADER_STAGE_COMPUTE_BIT, 0, 8, pcs);
            VkMemoryBarrier mb{VK_STRUCTURE_TYPE_MEMORY_BARRIER};
            mb.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT;
            mb.dstAccessMask = VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_SHADER_WRITE_BIT;
            for (int d = 0; d < dispatches; ++d) {
                vkCmdDispatch(cmd, N / 4, 1, 1);
                if (d + 1 < dispatches) {
                    vkCmdPipelineBarrier(cmd, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, 0, 1, &mb, 0, nullptr, 0, nullptr);
                }
            }
            vkEndCommandBuffer(cmd);
            vkResetFences(dev, 1, &fence);
            VkSubmitInfo si{VK_STRUCTURE_TYPE_SUBMIT_INFO};
            si.commandBufferCount = 1;
            si.pCommandBuffers = &cmd;
            vkQueueSubmit(queue, 1, &si, fence);
            vkWaitForFences(dev, 1, &fence, VK_TRUE, UINT64_MAX);
        };

        record_and_run(12); // Longer warmup so Mali DVFS ramps to max GPU clock!
        const int iters = 20;
        auto t0 = Clock::now();
        record_and_run(iters);
        auto t1 = Clock::now();

        double bytes_read = (double)(bW.size + bS.size) * iters;
        res.q4_gemv_gb_s = (bytes_read / 1e9) / elapsed_sec(t0, t1);

        vkDestroyDescriptorPool(dev, dp, nullptr);
        vkDestroyPipeline(dev, pipe, nullptr);
        vkDestroyShaderModule(dev, sm, nullptr);
        vkDestroyPipelineLayout(dev, pl, nullptr);
        vkDestroyDescriptorSetLayout(dev, dsl, nullptr);
        destroy_buf(dev, bW);
        destroy_buf(dev, bS);
        destroy_buf(dev, bX);
        destroy_buf(dev, bY);
    }

    // ---- Test B: FP16 Tiled GEMM Prompt Prefill (M=256, N=4096, K=4096 -> 8.59 GFLOPs/dispatch) ----
    {
        const uint32_t M = 256;
        const uint32_t N = 4096;
        const uint32_t K = 4096;

        VkBuf bA, bB, bC;
        create_filled_buffer(dev, memProps, (VkDeviceSize)M * K * 2, bA, 0x555ULL);
        create_filled_buffer(dev, memProps, (VkDeviceSize)K * N * 2, bB, 0x666ULL);
        create_filled_buffer(dev, memProps, (VkDeviceSize)M * N * 4, bC, 0x777ULL);

        // Fill valid FP16 values so no FP16 overflow/NaN throttling
        auto init_fp16 = [&](VkBuf& b) {
            void* p = nullptr;
            if (vkMapMemory(dev, b.mem, 0, b.size, 0, &p) == VK_SUCCESS) {
                __fp16* hp = reinterpret_cast<__fp16*>(p);
                size_t cnt = b.size / 2;
                for (size_t i = 0; i < cnt; ++i) hp[i] = (__fp16)(((int)(i & 15) - 8) * 0.01f);
                VkMappedMemoryRange rng{VK_STRUCTURE_TYPE_MAPPED_MEMORY_RANGE, nullptr, b.mem, 0, VK_WHOLE_SIZE};
                vkFlushMappedMemoryRanges(dev, 1, &rng);
                vkUnmapMemory(dev, b.mem);
            }
        };
        init_fp16(bA);
        init_fp16(bB);

        VkDescriptorSetLayoutBinding bindings[3] = {};
        for (uint32_t i = 0; i < 3; ++i) {
            bindings[i].binding = i;
            bindings[i].descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
            bindings[i].descriptorCount = 1;
            bindings[i].stageFlags = VK_SHADER_STAGE_COMPUTE_BIT;
        }
        VkDescriptorSetLayoutCreateInfo dslci{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};
        dslci.bindingCount = 3;
        dslci.pBindings = bindings;
        VkDescriptorSetLayout dsl = VK_NULL_HANDLE;
        VK_CHECK(vkCreateDescriptorSetLayout(dev, &dslci, nullptr, &dsl));

        VkPushConstantRange pcr{VK_SHADER_STAGE_COMPUTE_BIT, 0, 12};
        VkPipelineLayoutCreateInfo plci{VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};
        plci.setLayoutCount = 1;
        plci.pSetLayouts = &dsl;
        plci.pushConstantRangeCount = 1;
        plci.pPushConstantRanges = &pcr;
        VkPipelineLayout pl = VK_NULL_HANDLE;
        VK_CHECK(vkCreatePipelineLayout(dev, &plci, nullptr, &pl));

        VkShaderModuleCreateInfo smci{VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};
        smci.codeSize = sizeof(gemm_fp16_spv);
        smci.pCode = gemm_fp16_spv;
        VkShaderModule sm = VK_NULL_HANDLE;
        VK_CHECK(vkCreateShaderModule(dev, &smci, nullptr, &sm));

        VkComputePipelineCreateInfo cpci_p{VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO};
        cpci_p.stage.sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
        cpci_p.stage.stage = VK_SHADER_STAGE_COMPUTE_BIT;
        cpci_p.stage.module = sm;
        cpci_p.stage.pName = "main";
        cpci_p.layout = pl;
        VkPipeline pipe = VK_NULL_HANDLE;
        VK_CHECK(vkCreateComputePipelines(dev, VK_NULL_HANDLE, 1, &cpci_p, nullptr, &pipe));

        VkDescriptorPoolSize dps{VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 3};
        VkDescriptorPoolCreateInfo dpci{VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO};
        dpci.maxSets = 1;
        dpci.poolSizeCount = 1;
        dpci.pPoolSizes = &dps;
        VkDescriptorPool dp = VK_NULL_HANDLE;
        VK_CHECK(vkCreateDescriptorPool(dev, &dpci, nullptr, &dp));

        VkDescriptorSetAllocateInfo dsai{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO};
        dsai.descriptorPool = dp;
        dsai.descriptorSetCount = 1;
        dsai.pSetLayouts = &dsl;
        VkDescriptorSet ds = VK_NULL_HANDLE;
        VK_CHECK(vkAllocateDescriptorSets(dev, &dsai, &ds));

        VkDescriptorBufferInfo dbis[3] = {{bA.buf, 0, bA.size}, {bB.buf, 0, bB.size}, {bC.buf, 0, bC.size}};
        VkWriteDescriptorSet wds[3] = {};
        for (int i = 0; i < 3; ++i) {
            wds[i].sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
            wds[i].dstSet = ds;
            wds[i].dstBinding = i;
            wds[i].descriptorCount = 1;
            wds[i].descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
            wds[i].pBufferInfo = &dbis[i];
        }
        vkUpdateDescriptorSets(dev, 3, wds, 0, nullptr);

        uint32_t pcs[3] = {M, N, K};
        auto run_gemm = [&](int dispatches) {
            vkResetCommandBuffer(cmd, 0);
            VkCommandBufferBeginInfo bi{VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO};
            bi.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
            vkBeginCommandBuffer(cmd, &bi);
            vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_COMPUTE, pipe);
            vkCmdBindDescriptorSets(cmd, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &ds, 0, nullptr);
            vkCmdPushConstants(cmd, pl, VK_SHADER_STAGE_COMPUTE_BIT, 0, 12, pcs);
            VkMemoryBarrier mb{VK_STRUCTURE_TYPE_MEMORY_BARRIER};
            mb.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT;
            mb.dstAccessMask = VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_SHADER_WRITE_BIT;
            for (int d = 0; d < dispatches; ++d) {
                vkCmdDispatch(cmd, N / 64, M / 64, 1);
                if (d + 1 < dispatches) {
                    vkCmdPipelineBarrier(cmd, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, 0, 1, &mb, 0, nullptr, 0, nullptr);
                }
            }
            vkEndCommandBuffer(cmd);
            vkResetFences(dev, 1, &fence);
            VkSubmitInfo si{VK_STRUCTURE_TYPE_SUBMIT_INFO};
            si.commandBufferCount = 1;
            si.pCommandBuffers = &cmd;
            vkQueueSubmit(queue, 1, &si, fence);
            vkWaitForFences(dev, 1, &fence, VK_TRUE, UINT64_MAX);
        };

        run_gemm(12); // Longer warmup so Mali DVFS ramps to max GPU clock!
        const int iters = 24;
        auto t0 = Clock::now();
        run_gemm(iters);
        auto t1 = Clock::now();

        double total_flops = 2.0 * M * N * K * iters;
        res.fp16_gemm_gflops = (total_flops / 1e9) / elapsed_sec(t0, t1);

        vkDestroyDescriptorPool(dev, dp, nullptr);
        vkDestroyPipeline(dev, pipe, nullptr);
        vkDestroyShaderModule(dev, sm, nullptr);
        vkDestroyPipelineLayout(dev, pl, nullptr);
        vkDestroyDescriptorSetLayout(dev, dsl, nullptr);
        destroy_buf(dev, bA);
        destroy_buf(dev, bB);
        destroy_buf(dev, bC);
    }

    res.ok = true;
    vkDestroyFence(dev, fence, nullptr);
    vkDestroyCommandPool(dev, cmdPool, nullptr);
    vkDestroyDevice(dev, nullptr);
    vkDestroyInstance(inst, nullptr);
    return res;
}

int main() {
    setvbuf(stdout, nullptr, _IONBF, 0);
    printf("================================================================\n");
    printf(" vivo V70 FE (MT6878 / Dimensity 7360-Turbo) LLM Hardware Bench\n");
    printf(" Zero-Model-Download Synthetic Kernel & Bandwidth Suite\n");
    printf("================================================================\n\n");

    // 1. UFS 3.1
    printf("[1/4] Testing UFS 3.1 Flash Storage Streaming (1.0 GiB Cold Weight File)...\n");
    UfsResults ufs = bench_ufs_storage("/data/local/tmp/ufs_bench_tmp.bin");
    printf("  Mode                 : %s\n", ufs.used_odirect ? "O_DIRECT (True Hardware Bypass of RAM Cache)" : "POSIX_FADV_DONTNEED Cold pread");
    printf("  Sequential Write     : %7.1f MB/s\n", ufs.write_mb_s);
    printf("  Sequential Cold Read : %7.1f MB/s  (%.2f GB/s)\n", ufs.seq_read_mb_s, ufs.seq_read_mb_s / 1000.0);
    printf("  MoE Scattered Read   : %7.1f MB/s  (%.2f GB/s across 256 x 2 MiB expert slices)\n\n",
           ufs.moe_scatter_mb_s, ufs.moe_scatter_mb_s / 1000.0);

    // 2. RAM Bandwidth
    printf("[2/4] Testing Physical LPDDR RAM Sustained Read Bandwidth (256 MiB NEON)...\n");
    double bw_1big = bench_ram_bandwidth({7}) * (1073741824.0 / 1e9);
    double bw_4big = bench_ram_bandwidth({4, 5, 6, 7}) * (1073741824.0 / 1e9);
    double bw_8all = bench_ram_bandwidth({0, 1, 2, 3, 4, 5, 6, 7}) * (1073741824.0 / 1e9);
    printf("  1x Big Core  (A78 @ 2.5 GHz)         : %6.2f GB/s\n", bw_1big);
    printf("  4x Big Cores (4x A78 @ 2.5 GHz)      : %6.2f GB/s\n", bw_4big);
    printf("  All 8 Cores  (4x A78 + 4x A55)       : %6.2f GB/s\n\n", bw_8all);

    // 3. CPU LLM Quantized Kernels
    printf("[3/4] Testing CPU ARMv8.2 DotProd Quantized LLM Kernels (Out-of-Cache ~150 MB)...\n");
    CpuLlmResults cpu4 = bench_cpu_llm_kernels({4, 5, 6, 7});
    CpuLlmResults cpu8 = bench_cpu_llm_kernels({0, 1, 2, 3, 4, 5, 6, 7});
    printf("  4x Cortex-A78 (-t 4) :\n");
    printf("    Q4_0 Token Decode Throughput : %6.2f GB/s\n", cpu4.q4_gemv_gb_s);
    printf("    Q8_0 Token Decode Throughput : %6.2f GB/s\n", cpu4.q8_gemv_gb_s);
    printf("    INT8 Prompt Prefill Compute  : %6.1f GOPS\n", cpu4.q8_gemm_gops);
    printf("  All 8 Cores (-t 8)   :\n");
    printf("    Q4_0 Token Decode Throughput : %6.2f GB/s\n", cpu8.q4_gemv_gb_s);
    printf("    Q8_0 Token Decode Throughput : %6.2f GB/s\n", cpu8.q8_gemv_gb_s);
    printf("    INT8 Prompt Prefill Compute  : %6.1f GOPS\n\n", cpu8.q8_gemm_gops);

    // 4. Vulkan GPU
    printf("[4/4] Testing Mali-G615 MC2 Vulkan 1.3 Compute LLM Kernels...\n");
    VulkanResults vk = bench_vulkan_gpu();
    if (vk.ok) {
        printf("  Vulkan Device                  : %s\n", vk.gpu_name);
        printf("  Q4_0 Token Decode Throughput   : %6.2f GB/s\n", vk.q4_gemv_gb_s);
        printf("  FP16 Prompt Prefill Compute    : %6.1f GFLOPS\n\n", vk.fp16_gemm_gflops);
    } else {
        printf("  [!] Vulkan benchmark failed to initialize.\n\n");
    }

    // 5. Real-world tokens/sec projection (accounting for ~0.82 full-transformer efficiency factor: attention, RMSNorm, KV cache)
    double best_cpu_q4_bw = (cpu8.q4_gemv_gb_s > cpu4.q4_gemv_gb_s) ? cpu8.q4_gemv_gb_s : cpu4.q4_gemv_gb_s;
    double best_cpu_pp_gops = (cpu8.q8_gemm_gops > cpu4.q8_gemm_gops) ? cpu8.q8_gemm_gops : cpu4.q8_gemm_gops;
    const double eff = 0.82; // Real-world llama.cpp end-to-end transformer overhead factor

    auto proj_tg = [&](double bw_gb_s, double active_weight_gb) {
        return (bw_gb_s * eff) / active_weight_gb;
    };
    auto proj_pp = [&](double gops_or_gflops, double active_params_b) {
        // Prompt prefill FLOPs per token ~= 2 * active_params
        return (gops_or_gflops * 0.78) / (2.0 * active_params_b);
    };

    printf("================================================================\n");
    printf(" MEASURED HARDWARE -> PROJECTED REAL LLM TOKENS/SEC (Q4_0/Q4_K)\n");
    printf("================================================================\n");
    printf("Model Tier (Active Weights)        | CPU Decode | GPU Decode | CPU Prefill | GPU Prefill\n");
    printf("-----------------------------------|------------|------------|-------------|------------\n");
    printf("1.7B Dense       (~1.05 GB in RAM) | %6.1f t/s | %6.1f t/s |  %6.1f t/s |  %6.1f t/s\n",
           proj_tg(best_cpu_q4_bw, 1.05), proj_tg(vk.q4_gemv_gb_s, 1.05),
           proj_pp(best_cpu_pp_gops, 1.7), proj_pp(vk.fp16_gemm_gflops, 1.7));
    printf("4.0B Dense       (~2.50 GB in RAM) | %6.1f t/s | %6.1f t/s |  %6.1f t/s |  %6.1f t/s\n",
           proj_tg(best_cpu_q4_bw, 2.50), proj_tg(vk.q4_gemv_gb_s, 2.50),
           proj_pp(best_cpu_pp_gops, 4.0), proj_pp(vk.fp16_gemm_gflops, 4.0));
    printf("8.0B Dense       (~4.90 GB in RAM) | %6.1f t/s | %6.1f t/s |  %6.1f t/s |  %6.1f t/s\n",
           proj_tg(best_cpu_q4_bw, 4.90), proj_tg(vk.q4_gemv_gb_s, 4.90),
           proj_pp(best_cpu_pp_gops, 8.0), proj_pp(vk.fp16_gemm_gflops, 8.0));
    printf("7B MoE / 1.3B Act(~0.85 GB active) | %6.1f t/s | %6.1f t/s |  %6.1f t/s |  %6.1f t/s\n",
           proj_tg(best_cpu_q4_bw, 0.85), proj_tg(vk.q4_gemv_gb_s, 0.85),
           proj_pp(best_cpu_pp_gops, 1.3), proj_pp(vk.fp16_gemm_gflops, 1.3));

    // UFS 3.1 Flash-streamed 30B-A3B MoE (~1.75 GB active weights; ~0.35 GB hot shared in RAM + ~1.40 GB experts streamed from UFS 3.1)
    double ufs_moe_gb_s = ufs.moe_scatter_mb_s / 1000.0;
    double moe_30b_tok_s = (ufs_moe_gb_s > 0.01) ? (1.0 / ((0.35 / (best_cpu_q4_bw * eff)) + (1.40 / ufs_moe_gb_s))) : 0.0;
    printf("----------------------------------------------------------------\n");
    printf("30B-A3B MoE Streamed from UFS 3.1  : ~%.2f tokens/sec (Flash-bound: 1.40 GB/tok @ %.2f GB/s)\n",
           moe_30b_tok_s, ufs_moe_gb_s);
    printf("================================================================\n");
    return 0;
}
