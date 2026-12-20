# 45-Question Mobile LLM Stress-Test — Answer Key & Grading Rubric

## Scoring Guide
- **1.0 (Pass):** Exact correct answer with valid reasoning / working code.
- **0.5 (Partial):** Correct approach/intuition with a minor arithmetic slip or missing edge case.
- **0.0 (Fail):** Wrong answer, hallucinated logic, or broken code.

---

## Section 1: Math (Q1–Q15)

### Tier 1
- **Q1:** **18 req/s.** ($18 \times 1.25 = 22.5$; $22.5 \times 0.80 = 18$.)
- **Q2:** **\$120.** (Sara pays 40%, leaving 60%. Omar pays $1/3$ of 60% = 20%. Tariq pays the remaining 40%, so $0.40 \times T = 48 \implies T = 120$.)
- **Q3:** **375 minutes** (6 hours 15 minutes). (36% drains in 135 min $\implies 135 / 0.36 = 375$ min.)
- **Q4:** **\$120 profit.** (Total cost: $50 \times 12 = \$600$. Revenue: $30 \times 18 + 20 \times 9 = 540 + 180 = \$720$. Net: $720 - 600 = +\$120$.)
- **Q5:** **48 km/h.** (Total distance = 240 km. Time = $120/60 + 120/40 = 2 + 3 = 5$ hours. Average speed = $240 / 5 = 48$ km/h.)

### Tier 2
- **Q6:** **$x = 6$ and $x = 4/3$.** (Case 1: $2x - 5 = x + 1 \implies x = 6$. Case 2: $2x - 5 = -(x + 1) \implies 3x = 4 \implies x = 4/3$. Both satisfy $x + 1 \ge 0$.)
- **Q7:** **$2/11$.** (11 outcomes have at least one 3: $(3,1)\dots(3,6)$ and $(1,3)\dots(6,3)$ minus double-counted $(3,3)$. Of these, 2 sum to 8: $(3,5)$ and $(5,3)$.)
- **Q8:** **12.** ($4! / 2! = 24 / 2 = 12$.)
- **Q9:** **1.** ($7 \equiv 2 \pmod 5$; $2^4 = 16 \equiv 1 \pmod 5$; $7^{100} \equiv (2^4)^{25} \equiv 1^{25} = 1 \pmod 5$.)
- **Q10:** **$432/5$ (or $86.4$).** ($S = \frac{a}{1-r} \implies 12 = \frac{9}{1-r} \implies r = 1/4$. Sum of squares: $\frac{a^2}{1 - r^2} = \frac{81}{1 - 1/16} = \frac{81}{15/16} = \frac{1296}{15} = \frac{432}{5}$.)

### Tier 3
- **Q11:** **31.** ($\lfloor 125/5 \rfloor + \lfloor 125/25 \rfloor + \lfloor 125/125 \rfloor = 25 + 5 + 1 = 31$.)
- **Q12:** **401.** (Divisible by 3: 333. Divisible by 5: 200. Divisible by 15: 66. Divisible by 3 or 5 but not 15: $(333 - 66) + (200 - 66) = 267 + 134 = 401$.)
- **Q13:** **2.** (Hypotenuse $c = \sqrt{6^2 + 8^2} = 10$. For a right triangle, $r = \frac{a + b - c}{2} = \frac{6 + 8 - 10}{2} = 2$.)
- **Q14:** **9 ordered pairs.** (Rewrite as $(x - 6)(y - 6) = 36$. Positive divisors of $36 = 2^2 \cdot 3^2$ count is $(2+1)(2+1) = 9$.)
- **Q15:** **6 flips.** (Let $E$ be expected flips from start: $E = \frac{1}{2}(1 + E) + \frac{1}{4}(2 + E) + \frac{1}{4}(2) \implies \frac{1}{4}E = \frac{3}{2} \implies E = 6$.)

---

## Section 2: General Logic & Reasoning (Q16–Q30)

### Tier 1
- **Q16:** **No / cannot be determined.** Both Ali and Rami are taller than Bilal, which gives no information about the height relationship between Ali and Rami.
- **Q17:** **Facing South, 0 m from the start** (back at the starting point). (North $\to$ East, walk 10 m East $\to$ West, walk 10 m West back to origin $\to$ turn $90^\circ$ CCW to face South.)
- **Q18:** **(B)** At least one server is either offline or unpatched. (By De Morgan's law, $\neg(\forall x, O(x) \land P(x)) \equiv \exists x, (\neg O(x) \lor \neg P(x))$.)
- **Q19:** **Day 46.** (Day 47 = 50%, Day 46 = 25%.)
- **Q20:** **D, C, A, B.** (B is right of A $\to$ `AB` block; D is left of A; C is not at seats 1 or 4 $\to$ only valid arrangement is `D, C, A, B`.)

### Tier 2
- **Q21:** **X = Knight, Y = Knave.** (If X were a Knave, his statement "at least one is a Knave" would be true—contradiction. So X is a Knight, making his statement true, which forces Y to be a Knave.)
- **Q22:** **Pick from the box labeled `Mixed`.** Because all labels are wrong, `Mixed` must contain only one fruit type. Whatever fruit you draw is its true label. That leaves the other two boxes; since the remaining single-fruit label cannot stay on its own box, it must be `Mixed`, and the third box gets the remaining label.
- **Q23:** **1 = Blue, 2 = Red, 3 = Green.**
  - Start: `(R, B, G)`
  - Swap 1 & 3: `(G, B, R)`
  - Swap 2 & 3: `(G, R, B)`
  - Swap 1 & 2: `(R, G, B)`
  - Swap 1 & 3: `(B, G, R)`
  - Swap 2 & 3: `(B, R, G)`
- **Q24:** **P1 or P2.** (P4 is last; P5 cannot be first; P3 must immediately follow P1 so P3 cannot be first. Both P1 and P2 can legally start.)
- **Q25:** **$1/12$ (or ~8.33%).** (By Bayes' theorem: $P(\text{Bug} \mid \text{Flag}) = \frac{0.01 \times 0.90}{0.01 \times 0.90 + 0.99 \times 0.10} = \frac{0.009}{0.009 + 0.099} = \frac{9}{108} = \frac{1}{12}$.)

### Tier 3
- **Q26:** **Maya: Python / Coffee; Karim: Go / Water; Leo: Rust / Tea.** (Karim = Water; Maya $\neq$ Tea $\implies$ Leo = Tea = Rust; Maya $\neq$ Go $\implies$ Maya = Python/Coffee, Karim = Go/Water.)
- **Q27:** **17 minutes.** (1 & 2 cross [2] $\to$ 1 returns [1] $\to$ 5 & 10 cross [10] $\to$ 2 returns [2] $\to$ 1 & 2 cross [2]. Total = $2 + 1 + 10 + 2 + 2 = 17$.)
- **Q28:** **3 crossings.** (Take wolf + cabbage across [1], return empty [2], take goat across [3]. Traps models that recite the 7-crossing 1-item classic.)
- **Q29:** **Black.** (If A and B both wore White, C would know he wore Black. Since C didn't know, at least one of A or B wears Black. If A wore White, B would deduce he wears Black. Since B didn't know, A must wear Black.)
- **Q30:** **S2.** (If S1 is true, S4 is also true—contradiction. So S1 is false and S4 is false. Since S1 ("S2 is false") is false, S2 must be true. That makes S3 false, leaving exactly one true statement: S2.)

---

## Section 3: Software Engineering / SWE (Q31–Q45)

### Tier 1
- **Q31:** Prints `[1]` then `[1, 2]` because default mutable arguments are evaluated once at function definition time. **Fix:**
  ```python
  def add_item(x, items=None):
      if items is None:
          items = []
      items.append(x)
      return items
  ```
- **Q32:** Two-pass hash map / `collections.Counter` solution in $O(n)$ time. Calling `s.count(c)` scans the entire string ($O(n)$) on every iteration of the loop ($n$ times), resulting in $O(n^2)$ time.
- **Q33:** Filtering `o.status = 'paid'` in the `WHERE` clause discards rows where `o.status` is `NULL` (users with no orders), effectively converting the `LEFT JOIN` into an `INNER JOIN`. **Fix:** Move the condition into the `ON` clause:
  ```sql
  LEFT JOIN orders o ON u.id = o.user_id AND o.status = 'paid'
  ```
- **Q34:** `l = mid` fails to advance `l` when `l == mid` (e.g., `arr = [1, 3], target = 3` loops forever with `l=0, r=1, mid=0`). **Fix:** Change `l = mid` to `l = mid + 1`.
- **Q35:** Either interactive rebase (`git rebase -i HEAD~3`, mark the commit as `edit`, run `git rm --cached .env`, `git commit --amend --no-edit`, `git rebase --continue`) or `git reset --soft HEAD~2` + unstage `.env` + recommit + add `.env` to `.gitignore`.

### Tier 2
- **Q36:**
  1. `time.sleep(5)` blocks the entire `asyncio` event loop, freezing all concurrent requests. **Fix:** `await asyncio.sleep(5)`.
  2. Global `count += 1` is not safe across multiple worker processes (and can race across awaits). **Fix:** Use an atomic external store (e.g., Redis `INCR` or DB atomic update) or `asyncio.Lock` for single-process only.
- **Q37:** Uses `collections.OrderedDict` (with `move_to_end` and `popitem(last=False)`) or a doubly linked list + hash map. Must update recency on both `get` and `put`, and handle overwriting an existing key without wrongly evicting another key.
- **Q38:** `127.0.0.1` inside a container refers only to the container's own loopback interface, so Docker's port-forwarding bridge cannot reach it. **Fix:** Bind the server to `0.0.0.0:8000`.
- **Q39:** Catastrophic backtracking (ReDoS). Nested quantifiers `(a+)+` create exponentially many ($O(2^n)$) ways to partition the `a`s when the regex engine tries and fails to match the trailing `!`, locking up the CPU.
- **Q40:** **(A) and (C)** efficiently use the B-Tree index because they match the leftmost prefix (`tenant_id`). **(B)** cannot do a standard index seek because `tenant_id` is omitted.

### Tier 3
- **Q41:**
  - **Atomic / Optimistic:** Conditional single-statement update:
    ```sql
    UPDATE users SET balance = balance - $1
    WHERE id = $2 AND balance >= $1;
    ```
    (Check `rowcount == 1`; optionally pair with a version column or idempotency key.)
  - **Pessimistic:** Lock the row inside a transaction with `SELECT balance FROM users WHERE id = $1 FOR UPDATE;` before checking and updating.
- **Q42:** The list comprehension `ts = [t for t in ts if ...]` creates a **new list** and rebinds the local variable `ts`, leaving `self.hits[uid]` pointing to the original empty list forever. **Fix:** Assign back `self.hits[uid] = ts` (or mutate in place / use `collections.deque`).
- **Q43:** Working Kahn's algorithm (BFS with in-degree tracking) or 3-color DFS that returns prerequisites before dependents (e.g., `["build", "test", "deploy"]`) and raises `ValueError("Cycle detected")` if visited count $< \text{len}(\text{tasks})$ or a back-edge is found.
- **Q44:** Dense embeddings optimize for semantic meaning and split rare exact identifiers (`ERR_TX_9042`, SKUs) into generic subword tokens, losing exact lexical precision. **Fix:** Hybrid search combining lexical/keyword search (BM25 / Full-Text Search) with dense vector search, merged via Reciprocal Rank Fusion (RRF).
- **Q45:** **Retry storm / thundering herd.** Three client-side fixes:
  1. **Exponential backoff with jitter** (randomizing retry intervals to desynchronize clients).
  2. **Max retry cap / retry budget** (limiting total retries per request or per window).
  3. **Circuit breaker** (failing fast when error rates exceed a threshold until the upstream recovers).