import steel

open steel

def unit : Int := 10000000

def limits : List String :=
  [0, 1000, 9999, 10000, 10001, 11111, 12500, 14999, 15000, 30000].map fun reputation =>
    let real := if reputation = 0 then start else reputation
    s!"limit,{reputation},{offered (10 * unit) 2000 real}"

def closes : List String :=
  [80, 90, 99, 100, 101, 110, 119].map fun percent =>
    let back := unit * 100 / percent
    s!"close,{percent},{back},{owed back unit 2000000}"

def main : IO Unit :=
  (limits ++ closes).forM IO.println
