"""Prove transitions, not the implementation. Run with z3-solver==4.15.4.0."""
from z3 import And, Or, Not, If, Ints, Bools, Solver, unsat, sat


def prove(label, premise, claim):
    s = Solver()
    s.set(timeout=15000)
    s.add(premise)
    assert s.check() == sat, f"vacuous premise: {label}"
    s.add(Not(claim))
    result = s.check()
    if result != unsat:
        raise AssertionError((label, s.model() if result == sat else s.reason_unknown()))
    print("UNSAT negation:", label)


h, r, q, b, c, a, n = Ints("on_hand reserved quantity prior cents adjustment units")
valid = lambda stock, held: And(0 <= held, held <= stock)
initial = And(valid(h, r), q > 0)
prove("reserve", And(initial, h - r >= q), And(valid(h, r+q), h-(r+q)==h-r-q))
prove("cancel", And(initial, r >= q), And(valid(h, r-q), h-(r-q)==h-r+q))
prove("pay", And(initial, r >= q), And(valid(h-q, r-q), (h-q)-(r-q)==h-r))
prove("return", And(initial, a >= 0, a <= q), valid(h+a, r))
prove("import", And(initial, a >= r), valid(a, r))
prove("refund quantity cap", And(n > 0, b >= 0, b <= n-q, q > 0), And(b+q <= n, b+q>b))

# For nonnegative values, HALF_UP(x/n) = floor((2*x+n)/(2*n)).
# Characterize the integer quotient by its two bounds, with no floating point.
def rounded(k, value):
    numerator = 2*c*k+n
    return And(2*n*value <= numerator, numerator < 2*n*(value+1))

prev, goal, price = Ints("prev goal price")
domain = And(c >= 0, n > 0)
prove("rounded zero", And(domain, rounded(0, prev)), prev == 0)
prove("rounded whole", And(domain, rounded(n, goal)), goal == c)
step = And(domain, b >= 0, q > 0, b+q <= n, rounded(b, prev), rounded(b+q, goal))
prove("rounded prefix bounds", step, And(0 <= prev, prev <= goal, goal <= c))
prove("cumulative refund", And(prev>=0,goal>=prev,goal<=price), And(goal-prev>=0,prev+(goal-prev)==goal,prev+(goal-prev)<=price))
prove("full refund", And(prev>=0,goal==price,price>=prev),prev+(goal-prev)==price)

# Induction on the number of linearized commands for the same order.
pending, pay, close = Bools("pending pay close")
paid, released = Bools("paid released")
state = And(Not(And(paid,released)),pending==Not(Or(paid,released)))
applied = And(pending,pay)
cancelled = And(pending,close,Not(pay))
prove("payment excludes release",state,Not(And(Or(paid,applied),Or(released,cancelled))))
prove("settled order cannot repeat",And(state,Not(pending)),Not(Or(applied,cancelled)))

# Two writers present the same version. The second evaluates the locked row
# after the first transaction has either committed or rolled back.
version, expected = Ints("version expected")
eligible1, eligible2 = Bools("eligible1 eligible2")
first = And(eligible1, version == expected)
after = If(first, version+1, version)
second = And(eligible2, after == expected)
prove("one winner per version", version >= 1, Not(And(first, second)))
prove("one eligible writer commits", And(version >= 1, expected == version,
      Or(eligible1, eligible2)), If(second, after+1, after) == version+1)

# JAVA-02: each operation linearizes at a locked row; aborted writes leave no delta.
admins = Ints("admins")[0]
def remove_admin(count):
    return If(count > 1, count-1, count)
prove("two serialized removals preserve a manager", admins >= 1,
      remove_admin(remove_admin(admins)) >= 1)
done, authorized1, authorized2 = Bools("received authorized1 authorized2")
take1 = And(Not(done), authorized1)
take2 = And(Not(Or(done, take1)), authorized2)
delta = If(take1, a, 0) + If(take2, b, 0)
prove("two receipts cannot restore twice", And(q > 0, a >= 0, a <= q, b >= 0, b <= q),
      And(delta >= 0, delta <= q, Not(And(take1, take2))))
member, grant, same_kind, manager, self_review, replay = Bools(
    "member grant same_kind manager self_review replay")
may_vote = And(member, Or(manager, And(grant, same_kind)))
decision = And(may_vote, Not(replay), Not(self_review))
prove("no new self decision", self_review, Not(decision))
prove("revocation blocks replay and fresh decisions", And(Not(manager), Not(grant)),
      Not(Or(decision, And(may_vote, replay))))

s=Solver()
s.add(admins > 1, admins-2 == 0)
assert s.check()==sat
print("SAT two removals using stale admin counts:",s.model())

# Find witnesses for two tempting but incorrect designs.
s=Solver()
s.add(h==1,r==0,q==1,h-r>=q,r+q+q>h)
assert s.check()==sat
print("SAT stale precheck permits two reservations:",s.model())
s=Solver()
s.add(c==10000,n==3,((2*c+n)/(2*n))*n!=c)
assert s.check()==sat
print("SAT independently rounded thirds lose a cent:",s.model())

# JAVA-03. Demand is measured in fourteenths of a unit, with integer stock.
demand, stock, inbound, delivered = Ints("demand available timely delivered")
def replenish(d, a, t):
    gap = (d+13)/14 - a - t
    return If(gap > 0, gap, 0)

domain = And(demand >= 0, stock >= 0, inbound >= 0)
suggested = replenish(demand, stock, inbound)
supply = stock + inbound + suggested
prove("replenishment covers demand", domain, And(suggested >= 0, 14*supply >= demand))
prove("minimal whole replenishment", And(domain, suggested > 0), 14*(supply-1) < demand)
prove("delivery never double counted", And(domain, delivered >= 0, delivered <= inbound),
      suggested == replenish(demand, stock+delivered, inbound-delivered))
prove("merged quantity remains valid", And(a > 0, b > 0, a <= 1000000000-b),
      And(a+b > 0, a+b <= 1000000000))

# Recovery advances the fencing token before a new claim. Resetting it would
# let a delayed writer acknowledge an unrelated attempt with the same number.
old, last, claims = Ints("old_token last_token subsequent_claims")
prove("recovery fences every stale acknowledgement",
      And(old>0, old<=last, claims>=0), old < last+1+claims)
s=Solver()
s.add(old==1, last==10, claims==1, old==0+claims)
assert s.check()==sat
print("SAT resetting a lease token permits stale acknowledgement:",s.model())

# JAVA-06. Commits after the refresh snapshot keep independent dirty tickets.
base, delta, later, tickets = Ints("base captured_delta late_delta late_tickets")
valid = And(tickets >= 0, Or(tickets > 0, later == 0))
truth = base + delta + later
cached = base + delta
prove("ticket fallback preserves signed financial totals", valid,
      If(tickets > 0, truth, cached) == truth)
s = Solver()
s.add(valid, tickets == 1, later == -1, cached != truth)
assert s.check() == sat
print("SAT clearing tickets after aggregation loses a concurrent adjustment:", s.model())

# JAVA-08. Any instant belongs to exactly one of the three disjoint pieces
# iff it lies in the original closed rolling window. Units are arbitrary integers.
lo, hi, first_full, last_full, tick, units = Ints("lo hi first_full last_full tick units")
partition = And(lo < first_full, first_full <= last_full, last_full <= hi)
pieces = (If(And(tick >= lo, tick < first_full), units, 0)
          + If(And(tick >= first_full, tick < last_full), units, 0)
          + If(And(tick >= last_full, tick <= hi), units, 0))
prove("hour buckets plus exact edges count each contribution once", partition,
      pieces == If(And(tick >= lo, tick <= hi), units, 0))
prior, shard, inserted, removed = Ints("prior_total old_shard inserted removed")
prove("shard deltas preserve order count",
      And(prior >= shard, shard >= 0, inserted >= 0, removed >= 0, removed <= shard),
      And(prior-shard+(shard+inserted-removed) == prior+inserted-removed,
          prior+inserted-removed >= 0))
