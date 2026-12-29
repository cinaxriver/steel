import steel

open steel

def unit : Int := 10000000

def records : List Int :=
  [0, 1000, 9999, 10001, 11111, 14999, 15001, 30000] ++
    (List.range 121).map fun step => (Int.ofNat step) * 250

def percents : List Int :=
  [99, 100, 101, 119, 121, 124, 125, 400] ++
    (List.range 31).map fun step => 60 + (Int.ofNat step) * 3

def backings : List Int :=
  [400000, 2000000, 4000000, 10000000]

def limits : List String :=
  records.map fun reputation =>
    let real := if reputation = 0 then start else reputation
    s!"limit,{reputation},{offered (10 * unit) 2000 real}"

def closes : List String :=
  backings.flatMap fun backing =>
    percents.map fun percent =>
      let sold := min (backing * 5) (offered (10 * unit) 2000 15000)
      let back := sold * 100 / percent
      s!"close,{percent},{backing},{back},{owed back sold backing}"

def answers : List Int :=
  [-1, 0, 1, 19999999, 20000000, 20000001, 100000000]

def answer (value : Int) : Int → Option Int :=
  fun _ => if value < 0 then none else some value

def chain (values : List Int) : String :=
  let result := chained (offered (10 * unit) 2000 15000) (values.map answer)
  ",".intercalate (["chain", s!"{result}"] ++ values.map fun value => s!"{value}")

def chains : List String :=
  [chain []] ++
    (answers.flatMap fun first => answers.map fun second => chain [first, second]) ++
    [chain (List.replicate 8 100000000), chain [100000000, 5000000, 100000000, 2000000],
      chain [1, 2, 3, 4, 5, 6, 7, 8]]

def main : IO Unit :=
  (limits ++ closes ++ chains).forM IO.println
