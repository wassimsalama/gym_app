"""RQ1, Section B: Correlated Active Clause Coverage for the dashboard engine.

Predicates Q1-Q11 in study/rq1-test-requirements.md. For each clause in turn,
the other clauses are fixed so that clause alone decides the predicate (every
other clause false in an OR, true in an AND), and one test sets it true and one
false. In an all-OR or all-AND predicate the shared half of every pair is one
test, so n clauses need n + 1 tests. Test names carry the predicate and clause.

Q12 (admin metrics) is out of scope: it is not part of the dashboard.
Expected values were worked out by hand.
"""

from datetime import date, timedelta

import pytest

from app.services import plateaus, projection, prs, recap, stats, suggestions
from app.services.plateaus import CalorieContext, ExerciseHistory, RecoveryContext
from app.services.recap import BestLift
from app.services.smoothing import WeightPoint
from app.services.tdee import TdeeEstimate

AS_OF = date(2026, 11, 30)
RELIABLE = TdeeEstimate(estimate_kcal=2500, days_of_data=28, reliable=True)


# ── Q1 from_tdee: not reliable (a) or estimate is None (b) or mean is None (c) ──


def test_q1_all_false_reports_maintenance():
    result = suggestions.from_tdee(RELIABLE, mean_calories=2000.0)
    assert len(result) == 1
    assert result[0].kind == "tdee_update"
    # 500 kcal under: 500 * 7 / 7700 = 0.4545 kg a week.
    assert result[0].evidence["projected_weekly_kg"] == -0.45


def test_q1_a_unreliable_estimate_says_nothing():
    unreliable = TdeeEstimate(estimate_kcal=2500, days_of_data=5, reliable=False)
    assert suggestions.from_tdee(unreliable, mean_calories=2000.0) == []


def test_q1_b_missing_estimate_says_nothing():
    missing = TdeeEstimate(estimate_kcal=None, days_of_data=28, reliable=True)
    assert suggestions.from_tdee(missing, mean_calories=2000.0) == []


def test_q1_c_missing_mean_says_nothing():
    assert suggestions.from_tdee(RELIABLE, mean_calories=None) == []


# ── Q2 from_goal: projected None (a) or target None (b) or on_track None (c) ──

GOAL_ARGS = {"progress_pct": 40.0, "projected_date": "2027-02-01", "target_date": "2027-03-01"}


def test_q2_all_false_reports_projection_ahead():
    result = suggestions.from_goal(**GOAL_ARGS, on_track=True)
    assert len(result) == 1
    assert "ahead of the 2027-03-01" in result[0].message


def test_q2_all_false_reports_projection_behind():
    result = suggestions.from_goal(**GOAL_ARGS, on_track=False)
    assert "later than the 2027-03-01" in result[0].message


def test_q2_a_no_projection_says_nothing():
    args = {**GOAL_ARGS, "projected_date": None}
    assert suggestions.from_goal(**args, on_track=True) == []


def test_q2_b_no_target_says_nothing():
    args = {**GOAL_ARGS, "target_date": None}
    assert suggestions.from_goal(**args, on_track=True) == []


def test_q2_c_unknown_on_track_says_nothing():
    assert suggestions.from_goal(**GOAL_ARGS, on_track=None) == []


# ── Q3 from_low_intake: not reliable (a) or estimate is None (b) ──
# 14 logged days at 1400 kcal against 2500: 1400 < 0.6 * 2500 = 1500, so it fires.

LOW_DAYS: list[int | None] = [1400] * 14


def test_q3_all_false_flags_low_intake():
    result = suggestions.from_low_intake(RELIABLE, LOW_DAYS)
    assert len(result) == 1
    assert result[0].kind == "low_intake"
    assert result[0].evidence["pct_of_maintenance"] == 56


def test_q3_a_unreliable_estimate_says_nothing():
    unreliable = TdeeEstimate(estimate_kcal=2500, days_of_data=5, reliable=False)
    assert suggestions.from_low_intake(unreliable, LOW_DAYS) == []


def test_q3_b_missing_estimate_says_nothing():
    missing = TdeeEstimate(estimate_kcal=None, days_of_data=28, reliable=True)
    assert suggestions.from_low_intake(missing, LOW_DAYS) == []


# ── Q4/Q5 plateaus.detect: context attached only when informative ──
# A flat lift: four sessions at 100 kg e1RM, 0% spread, so it is plateaued.

FLAT = ExerciseHistory(
    exercise_id=1,
    exercise_name="Bench press",
    session_dates=[AS_OF - timedelta(days=7 * i) for i in range(4, 0, -1)],
    top_e1rms=[100.0, 100.0, 100.0, 100.0],
)


def _only_plateau(**context):
    found = plateaus.detect([FLAT], **context)
    assert len(found) == 1
    return found[0]


# Q4: calorie is not None (a) and deficit > 300 (b)


def test_q4_both_true_attaches_deficit():
    # 2400 - 2000 = 400 kcal deficit, over 300.
    plateau = _only_plateau(calorie=CalorieContext(mean_calories=2000.0, tdee_estimate=2400))
    assert plateau.calorie is not None
    assert plateau.evidence["deficit_kcal"] == 400


def test_q4_a_no_calorie_context():
    assert _only_plateau(calorie=None).calorie is None


def test_q4_b_deficit_at_threshold_is_not_informative():
    # Exactly 300 is not over 300.
    plateau = _only_plateau(calorie=CalorieContext(mean_calories=2100.0, tdee_estimate=2400))
    assert plateau.calorie is None
    assert "deficit_kcal" not in plateau.evidence


# Q5: recovery is not None (a) and shortfall >= 2 (b)


def test_q5_both_true_attaches_recovery():
    # Typical 3 rest days, recent 1: shortfall 2, at the threshold.
    plateau = _only_plateau(recovery=RecoveryContext(rest_days_recent=1, rest_days_typical=3.0))
    assert plateau.recovery is not None
    assert plateau.evidence["rest_days_recent"] == 1


def test_q5_a_no_recovery_context():
    assert _only_plateau(recovery=None).recovery is None


def test_q5_b_shortfall_under_threshold_is_not_informative():
    plateau = _only_plateau(recovery=RecoveryContext(rest_days_recent=1, rest_days_typical=2.9))
    assert plateau.recovery is None


# ── Q6 project_goal_date: slope None (a) or |slope| < 0.005 (b) ──
# Reached only when the goal is more than 0.05 kg away: 90 → 80 kg.


def test_q6_all_false_projects_a_date():
    # -10 kg at -0.1 kg/day is 100 days.
    assert projection.project_goal_date(90.0, 80.0, -0.1, as_of=AS_OF) == AS_OF + timedelta(
        days=100
    )


def test_q6_a_no_slope_no_date():
    assert projection.project_goal_date(90.0, 80.0, None, as_of=AS_OF) is None


def test_q6_b_flat_slope_no_date():
    assert projection.project_goal_date(90.0, 80.0, -0.004, as_of=AS_OF) is None


# ── Q7 evaluate: on_track is None when target is None (a) or projected is None (b) ──


def _series(start_kg: float, per_day: float) -> list[WeightPoint]:
    """21 days ending on AS_OF, smoothed weight moving `per_day`."""
    points = []
    for i in range(21):
        kg = round(start_kg + per_day * i, 3)
        points.append(WeightPoint(date=AS_OF - timedelta(days=20 - i), raw_kg=kg, smoothed_kg=kg))
    return points


def test_q7_all_false_compares_projection_with_target():
    # 92 → 90 kg over 20 days is -0.1 kg/day; 10 kg more is 100 days out,
    # inside a target 200 days away.
    result = projection.evaluate(
        start_kg=92.0,
        goal_kg=80.0,
        points=_series(92.0, -0.1),
        as_of=AS_OF,
        target_date=AS_OF + timedelta(days=200),
    )
    assert result.projected_date == AS_OF + timedelta(days=100)
    assert result.on_track is True


def test_q7_a_no_target_no_verdict():
    result = projection.evaluate(
        start_kg=92.0, goal_kg=80.0, points=_series(92.0, -0.1), as_of=AS_OF, target_date=None
    )
    assert result.projected_date is not None
    assert result.on_track is None


def test_q7_b_no_projection_no_verdict():
    result = projection.evaluate(
        start_kg=90.0,
        goal_kg=80.0,
        points=_series(90.0, 0.0),
        as_of=AS_OF,
        target_date=AS_OF + timedelta(days=200),
    )
    assert result.projected_date is None
    assert result.on_track is None


# ── Q8 epley_e1rm: weight <= 0 (a) or reps <= 0 (b) ──


def test_q8_all_false_estimates():
    # 100 * (1 + 5/30) = 116.67
    assert prs.epley_e1rm(100.0, 5) == pytest.approx(116.6667, abs=1e-4)


def test_q8_a_no_weight():
    assert prs.epley_e1rm(0.0, 5) == 0.0


def test_q8_b_no_reps():
    assert prs.epley_e1rm(100.0, 0) == 0.0


# ── Q9 was_a_record: previous best is not None (a) and e1rm > previous (b) ──


def test_q9_both_true_is_a_record():
    assert BestLift(1, "Squat", e1rm=120.0, previous_best=110.0).was_a_record is True


def test_q9_a_no_previous_best_is_not_a_record():
    assert BestLift(1, "Squat", e1rm=120.0, previous_best=None).was_a_record is False


def test_q9_b_equal_to_previous_is_not_a_record():
    assert BestLift(1, "Squat", e1rm=110.0, previous_best=110.0).was_a_record is False


# ── Q10 recap.build: start is not None (a) and end is not None (b) ──


def _recap(start: float | None, end: float | None):
    return recap.build(
        as_of=AS_OF,
        session_dates=[],
        set_volumes=[],
        logged_dates=set(),
        trained_dates=set(),
        smoothed_start=start,
        smoothed_end=end,
        best_lift=None,
    )


def test_q10_both_true_reports_the_change():
    assert _recap(80.0, 79.0).weight_delta_kg == pytest.approx(-1.0)


def test_q10_a_no_start():
    assert _recap(None, 79.0).weight_delta_kg is None


def test_q10_b_no_end():
    assert _recap(80.0, None).weight_delta_kg is None


# ── Q11 least_squares_slope: lengths differ (a) or fewer than 2 points (b) ──


def test_q11_all_false_fits_the_line():
    assert stats.least_squares_slope([0.0, 1.0, 2.0], [0.0, 2.0, 4.0]) == pytest.approx(2.0)


def test_q11_a_mismatched_lengths():
    assert stats.least_squares_slope([0.0, 1.0, 2.0], [0.0, 1.0]) is None


def test_q11_b_single_point():
    assert stats.least_squares_slope([1.0], [1.0]) is None
