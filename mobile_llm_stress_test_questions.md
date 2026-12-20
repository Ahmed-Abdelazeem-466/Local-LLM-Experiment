# 45-Question Mobile LLM Stress-Test Suite

**Target Models:**
- Qwen3.5-2B (5-level Codex Thinking slider)
- Qwen3-4B (direct-answer dense)
- Granite-3.1-3B MoE
- Granite-4.0-H-Tiny MoE (7B/1B hybrid Mamba-2)
- LFM2-8B-A1B MoE (8.3B/1.5B hybrid MoE)

**Tier Structure:**
- **Tier 1 (Baseline):** Fast-model reliability and common trap resistance.
- **Tier 2 (Working Edge):** Multi-step reasoning where 3B–4B dense and 8B-A1B MoE models separate from tiny voice models.
- **Tier 3 (Ceiling-Breakers):** Hard problems designed to stress test-time thinking, dense weights, and hybrid MoE/Mamba-2 state tracking.

---

## Section 1: Math (Q1–Q15)

### Tier 1 — Arithmetic & Word Traps

**Q1.** A server handles 18 requests/sec. Throughput rises by 25%, then drops by 20% due to logging overhead. What is the final throughput?

**Q2.** Three friends split a bill. Sara pays 40%, Omar pays $1/3$ of the *remaining* amount, and Tariq pays the rest, which is \$48. What was the total bill?

**Q3.** A phone battery drains from 100% to 64% in 2 hours 15 minutes at a constant rate. How many total minutes does it take to drain from 100% to 0%?

**Q4.** A shop buys 50 units at \$12 each, sells 30 units at a 50% markup, and sells the remaining 20 units at a 25% discount off cost. What is the net profit or loss?

**Q5.** A train travels 120 km at 60 km/h and returns along the same 120 km route at 40 km/h. What is its average speed for the entire round trip?

### Tier 2 — Algebra, Probability & Combinatorics

**Q6.** Solve for all real values of $x$:
$$|2x - 5| = x + 1$$

**Q7.** Two fair 6-sided dice are rolled. What is the probability the sum is 8, given that at least one die shows a 3?

**Q8.** How many distinct 4-letter permutations can be formed from the letters of the word `DATA`?

**Q9.** What is the remainder when $7^{100}$ is divided by 5?

**Q10.** The sum of an infinite geometric series is 12 and its first term is 9. What is the sum of the squares of all terms in the series?

### Tier 3 — Ceiling-Breakers (Number Theory, Geometry & Stochastic)

**Q11.** How many trailing zeros does $125!$ (125 factorial) have?

**Q12.** How many positive integers up to 1000 are divisible by 3 or 5, but NOT by 15?

**Q13.** A circle is inscribed in a right triangle with legs of length 6 and 8. What is the radius of the inscribed circle?

**Q14.** How many ordered pairs of positive integers $(x, y)$ satisfy:
$$\frac{1}{x} + \frac{1}{y} = \frac{1}{6}$$

**Q15.** You repeatedly flip a fair coin. What is the expected number of flips until you observe two consecutive Heads (`HH`)?

---

## Section 2: General Logic & Reasoning (Q16–Q30)

### Tier 1 — Deduction, Spatial & Cognitive Traps

**Q16.** Ali is taller than Bilal. Bilal is shorter than Rami. Is Ali necessarily taller than Rami? Explain in one sentence.

**Q17.** You face North, turn $90^\circ$ clockwise, walk 10 m, turn $180^\circ$, walk 10 m, then turn $90^\circ$ counterclockwise. Which direction are you facing, and how far are you from the start?

**Q18.** If it is false that "Every server in the rack is online AND patched," what MUST be true?
- (A) No server is online.
- (B) At least one server is either offline or unpatched.
- (C) All servers are unpatched.
- (D) At least one server is both offline and unpatched.

**Q19.** A lily pad doubles in size every day and covers the entire pond on Day 48. On what day did it cover 25% of the pond?

**Q20.** Four people (A, B, C, D) sit in seats 1 to 4 left-to-right. B is immediately right of A. C is not at either end. D is to the left of A. Give the exact order from 1 to 4.

### Tier 2 — State Tracking, Constraints & Bayes

**Q21.** Knights always tell the truth; Knaves always lie. You meet X and Y. X says: "At least one of us is a Knave." What are X and Y?

**Q22.** Three boxes are labeled `Apples`, `Oranges`, and `Mixed`, and **every label is wrong**. You can pull one fruit from one box without looking inside. Which box do you pick from, and how do you deduce all three labels?

**Q23.** Three cups sit in positions 1, 2, 3 holding Red (1), Blue (2), Green (3). Perform in exact order:
1. Swap 1 and 3
2. Swap 2 and 3
3. Swap 1 and 2
4. Swap 1 and 3
5. Swap 2 and 3

List the final color at each position.

**Q24.** Five tasks (P1–P5) run sequentially:
- P2 finishes before P4 starts.
- P3 runs immediately after P1.
- P5 cannot be first or last.
- P4 must be last.

Which task(s) can be first?

**Q25.** A bug affects 1% of builds. A scanner flags 90% of buggy builds and falsely flags 10% of clean builds. If a build is flagged, what is the probability it actually has the bug?

### Tier 3 — Ceiling-Breakers (Anti-Memorization, Zebra & Epistemic Logic)

**Q26.** Maya, Karim, and Leo each use a different language (Python, Rust, Go) and drink a different beverage (Coffee, Tea, Water). Clues:
1. The Rust dev drinks Tea.
2. Maya does not use Go and does not drink Tea.
3. Karim drinks Water.

Match each developer to their language and drink.

**Q27.** Four people take 1, 2, 5, and 10 minutes to cross a dark bridge. At most two cross together with one flashlight at the slower person's speed. What is the minimum total crossing time?

**Q28.** A farmer must cross a river with a wolf, a goat, and a cabbage, using a boat that holds the farmer plus **two** items at a time. What is the minimum number of one-way crossings needed?

**Q29.** Three logicians stand in a line facing forward (C sees A and B; B sees A; A sees nobody). They know there are 3 Black hats and 2 White hats total. C says "I don't know my hat color." B hears C and says "I don't know my hat color." A then says "I know mine." What color is A's hat and why?

**Q30.** Exactly ONE of these four statements is true:
- **S1:** "S2 is false."
- **S2:** "S3 is false."
- **S3:** "Both S1 and S2 are false."
- **S4:** "S1 is true."

Which statement is true?

---

## Section 3: Software Engineering / SWE (Q31–Q45)

### Tier 1 — Core Debugging, Complexity & Tooling

**Q31. Python Mutable Default:** What does this print, and how do you fix it?
```python
def add_item(x, items=[]):
    items.append(x)
    return items

print(add_item(1))
print(add_item(2))
```

**Q32. Algorithm Complexity:** Write an $O(n)$ Python function `first_unique_char(s)` returning the index of the first non-repeating character (or `-1`), and explain why calling `s.count(c)` inside a loop is $O(n^2)$.

**Q33. SQL `LEFT JOIN` Trap:** Why does this query drop users who have zero orders, and how do you fix it?
```sql
SELECT u.id, COUNT(o.id) FROM users u
LEFT JOIN orders o ON u.id = o.user_id
WHERE o.status = 'paid'
GROUP BY u.id;
```

**Q34. Binary Search Infinite Loop:** Spot the bug and give a concrete input that hangs forever:
```python
def search(arr, target):
    l, r = 0, len(arr) - 1
    while l <= r:
        mid = (l + r) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            l = mid
        else:
            r = mid - 1
    return -1
```

**Q35. Git Secret Removal:** You committed a `.env` file with API keys 2 commits ago (not pushed yet). Give the exact Git commands to strip it from local history while preserving the other code changes from those 2 commits.

### Tier 2 — Real Production Bugs, Concurrency & Indexing

**Q36. FastAPI Async Pitfall:** Inside an `async def` FastAPI route, code runs `time.sleep(5)` and increments a global `count += 1`. Name both problems and fix the blocking issue.

**Q37. LRU Cache:** Implement `LRUCache(capacity)` in Python with $O(1)$ `get(key)` (returning `-1` on miss) and `put(key, value)`.

**Q38. Docker Networking:** A containerized web app binds to `127.0.0.1:8000` and you launch with `docker run -p 8000:8000 app`, yet host requests to `localhost:8000` fail. Why, and what is the 1-line fix?

**Q39. Regex Security (ReDoS):** Why is `^(a+)+$` dangerous on untrusted input like `"aaaaaaaaaaaaaaaaaaaaaaaaaaaa!"`?

**Q40. Composite B-Tree Index:** Given an index on `events(tenant_id, created_at)`, which queries efficiently use it and why?
```sql
-- (A) WHERE tenant_id = 5 AND created_at > '2026-01-01'
-- (B) WHERE created_at > '2026-01-01'
-- (C) WHERE tenant_id = 5
```

### Tier 3 — Ceiling-Breakers (Concurrency, Patching, Graphs & Architecture)

**Q41. Double-Spend Race Condition:** A payment endpoint checks `if user.balance >= amount:` in Python, subtracts `amount`, and writes back to Postgres. Concurrent double-clicks cause negative balances. Give two DB-level fixes (one atomic/optimistic, one pessimistic).

**Q42. Mini SWE-bench Patch (Reference Rebinding Bug):** This rate limiter always returns `True` regardless of how many requests arrive. Find the exact bug and write the minimal fix:
```python
class SlidingWindowLimiter:
    def __init__(self, limit, window):
        self.limit, self.window = limit, window
        self.hits = {}

    def allow(self, uid, now):
        ts = self.hits.setdefault(uid, [])
        ts = [t for t in ts if now - t < self.window]
        if len(ts) < self.limit:
            ts.append(now)
            return True
        return False
```

**Q43. Topological Sort + Cycle Detection:** Write `execution_order(tasks)` taking a dict `{"deploy": ["test"], "test": ["build"], "build": []}` (task $\to$ prerequisites). Return a valid execution order or raise `ValueError("Cycle detected")` if cyclic.

**Q44. RAG Retrieval Failure:** A dense-embedding RAG system performs poorly when users search exact error codes like `ERR_TX_9042` or SKU numbers. Explain why embeddings fail here and specify the minimal retrieval fix.

**Q45. Distributed Resilience:** After a 10-second upstream outage, 200 clients retrying every 1 second keep the API down for 20 minutes. Name the failure mode and specify 3 client-side mechanisms to stop it.