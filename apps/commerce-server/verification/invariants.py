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

# Find witnesses for two tempting but incorrect designs.
s=Solver()
s.add(h==1,r==0,q==1,h-r>=q,r+q+q>h)
assert s.check()==sat
print("SAT stale precheck permits two reservations:",s.model())
s=Solver()
s.add(c==10000,n==3,((2*c+n)/(2*n))*n!=c)
assert s.check()==sat
print("SAT independently rounded thirds lose a cent:",s.model())
