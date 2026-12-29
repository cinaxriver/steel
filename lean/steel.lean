namespace steel

def full : Int := 10000
def start : Int := 10000
def newcomer : Int := 2500
def share : Int := 8000

def part (reputation : Int) : Int :=
  max newcomer (min (newcomer + Int.tdiv ((reputation - start) * 3) 2) full)

def offered (xlm cap reputation : Int) : Int :=
  xlm * cap / full * part reputation / full

def guarded (amount : Int) (rule : Option Int) : Int :=
  match rule with
  | none => 0
  | some answer => max 0 (min answer amount)

def chained (amount : Int) (rules : List (Int → Option Int)) : Int :=
  rules.foldl (fun left rule => guarded left (rule left)) amount

def owed (back sold backing : Int) : Int :=
  if sold ≤ back then backing + (back - sold) * share / full
  else max (backing - (sold - back)) 0

def after (xlm back sold backing : Int) : Int :=
  xlm - sold + back + backing - owed back sold backing

def least (fair sold backing : Int) (late broke : Bool) : Int :=
  if late || broke then fair else max fair (max (sold - backing) 0)

def paid (sold worth : Int) : Int :=
  sold + max (worth - sold) 0 * (full - share) / full

theorem part_bounds (reputation : Int) :
    newcomer ≤ part reputation ∧ part reputation ≤ full := by
  simp only [part, newcomer, full]
  omega

theorem part_monotone (low high : Int) (h : low ≤ high) : part low ≤ part high := by
  have scaled : Int.tdiv ((low - start) * 3) 2 ≤ Int.tdiv ((high - start) * 3) 2 :=
    Int.tdiv_le_tdiv (by decide) (by omega)
  simp only [part, newcomer, full]
  omega

theorem offered_within_cap (xlm cap reputation : Int) (hx : 0 ≤ xlm) (hc : 0 ≤ cap) :
    offered xlm cap reputation ≤ xlm * cap / full := by
  have bound := (part_bounds reputation).2
  have top : 0 ≤ xlm * cap / full :=
    Int.ediv_nonneg (Int.mul_nonneg hx hc) (by decide)
  have scaled : xlm * cap / full * part reputation ≤ xlm * cap / full * full :=
    Int.mul_le_mul_of_nonneg_left bound top
  have divided := Int.ediv_le_ediv (by decide : (0 : Int) < full) scaled
  rw [Int.mul_ediv_cancel _ (by decide : full ≠ 0)] at divided
  exact divided

theorem record_never_shrinks_the_limit
    (xlm cap low high : Int) (hx : 0 ≤ xlm) (hc : 0 ≤ cap) (h : low ≤ high) :
    offered xlm cap low ≤ offered xlm cap high := by
  have top : 0 ≤ xlm * cap / full :=
    Int.ediv_nonneg (Int.mul_nonneg hx hc) (by decide)
  have scaled : xlm * cap / full * part low ≤ xlm * cap / full * part high :=
    Int.mul_le_mul_of_nonneg_left (part_monotone low high h) top
  exact Int.ediv_le_ediv (by decide) scaled

theorem rule_only_shrinks (amount : Int) (rule : Option Int) (h : 0 ≤ amount) :
    0 ≤ guarded amount rule ∧ guarded amount rule ≤ amount := by
  cases rule <;> simp only [guarded] <;> omega

theorem composed_rules_only_shrink
    (rules : List (Int → Option Int)) (amount : Int) (h : 0 ≤ amount) :
    0 ≤ chained amount rules ∧ chained amount rules ≤ amount := by
  induction rules generalizing amount with
  | nil => exact ⟨h, Int.le_refl amount⟩
  | cons rule rest step =>
    have first := rule_only_shrinks amount (rule amount) h
    have later := step (guarded amount (rule amount)) first.1
    exact ⟨later.1, Int.le_trans later.2 first.2⟩

theorem nothing_is_created (xlm back sold backing : Int) :
    after xlm back sold backing + owed back sold backing = xlm - sold + back + backing := by
  simp only [after]
  omega

theorem seller_loses_at_most_the_collateral
    (back sold backing : Int) (h : 0 ≤ backing) :
    0 ≤ owed back sold backing ∧ backing - owed back sold backing ≤ backing := by
  simp only [owed, share, full]
  split <;> omega

theorem savers_whole_while_covered
    (xlm back sold backing : Int) (covered : sold - back ≤ backing) :
    xlm ≤ after xlm back sold backing := by
  simp only [after, owed, share, full]
  split <;> omega

theorem savers_lose_only_the_uncovered_part
    (xlm back sold backing : Int) (short : backing < sold - back) (h : 0 ≤ backing) :
    xlm - after xlm back sold backing = sold - back - backing := by
  simp only [after, owed, share, full]
  split <;> omega

theorem timely_close_cannot_cost_savers
    (xlm back fair sold backing : Int) (filled : least fair sold backing false false ≤ back) :
    xlm ≤ after xlm back sold backing := by
  apply savers_whole_while_covered
  simp only [least, Bool.or_self, Bool.false_eq_true, ite_false] at filled
  omega

theorem repay_returns_everything (sold worth : Int) : sold ≤ paid sold worth := by
  simp only [paid, share, full]
  omega

end steel
