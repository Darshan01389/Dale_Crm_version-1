from __future__ import annotations

import math
import logging
from datetime import datetime, date
from typing import Dict, Any, List, Optional, Tuple
from collections import defaultdict

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sqlalchemy.orm import Session

from app.models.deal import Deal
from app.models.user import User

try:
    from lightgbm import LGBMRegressor
    _HAS_LGBM_REG = True
except ImportError:
    LGBMRegressor = None
    _HAS_LGBM_REG = False

log = logging.getLogger(__name__)

MIN_REQUIRED_MONTHS = 10  # Minimum monthly buckets needed for 6-fold rolling-origin validation + min 4 training points
ROLLING_FOLDS = 6


def _add_months(year: int, month: int, delta: int) -> Tuple[int, int]:
    total = (year * 12 + (month - 1)) + delta
    return total // 12, (total % 12) + 1


def _month_str(year: int, month: int) -> str:
    return f"{year:04d}-{month:02d}"


def _build_lag_features(series: List[float], idx: int, month_num: int) -> List[float]:
    """
    Strictly uses values at indices < idx (never future information).
    Features: [lag_1, lag_2, lag_3, roll_mean_3, diff_1, trend_idx, month_sin, month_cos]
    """
    lag_1 = series[idx - 1]
    lag_2 = series[idx - 2] if idx >= 2 else lag_1
    lag_3 = series[idx - 3] if idx >= 3 else lag_2
    recent = series[max(0, idx - 3):idx]
    roll_mean_3 = float(np.mean(recent)) if recent else lag_1
    diff_1 = lag_1 - lag_2
    angle = 2.0 * math.pi * (month_num / 12.0)
    return [
        float(lag_1),
        float(lag_2),
        float(lag_3),
        roll_mean_3,
        float(diff_1),
        float(idx),
        math.sin(angle),
        math.cos(angle),
    ]


def _moving_average_predict(train_series: List[float], window: int = 3) -> float:
    if not train_series:
        return 0.0
    return float(np.mean(train_series[-min(window, len(train_series)):]))


def _exponential_smoothing_predict(train_series: List[float]) -> float:
    """
    Simple Exponential Smoothing with alpha selected strictly on train_series one-step-ahead SSE.
    """
    if not train_series:
        return 0.0
    if len(train_series) < 3:
        return float(train_series[-1])

    best_alpha = 0.4
    best_sse = float("inf")
    for alpha in (0.2, 0.35, 0.5, 0.65, 0.8):
        level = train_series[0]
        sse = 0.0
        for val in train_series[1:]:
            sse += (val - level) ** 2
            level = alpha * val + (1.0 - alpha) * level
        if sse < best_sse:
            best_sse = sse
            best_alpha = alpha

    level = train_series[0]
    for val in train_series[1:]:
        level = best_alpha * val + (1.0 - best_alpha) * level
    return float(level)


def _ml_regression_predict(
    train_series: List[float],
    train_months: List[int],
    target_month_num: int,
    model_type: str,
    random_state: int = 42,
) -> float:
    """
    Fits RandomForestRegressor or LGBMRegressor strictly on lag features constructed
    for indices [3 .. len(train_series)-1], then predicts index len(train_series).
    """
    n = len(train_series)
    start_idx = 3 if n >= 6 else 1
    X_rows = []
    y_rows = []
    for i in range(start_idx, n):
        X_rows.append(_build_lag_features(train_series, i, train_months[i]))
        y_rows.append(train_series[i])

    X_arr = np.asarray(X_rows, dtype=float)
    y_arr = np.asarray(y_rows, dtype=float)

    if model_type == "lightgbm" and _HAS_LGBM_REG:
        model = LGBMRegressor(
            n_estimators=50,
            learning_rate=0.08,
            num_leaves=7,
            min_child_samples=2,
            min_data_in_bin=1,
            random_state=random_state,
            verbose=-1,
            n_jobs=1,
        )
    else:
        model = RandomForestRegressor(
            n_estimators=80,
            max_depth=5,
            min_samples_leaf=1,
            random_state=random_state,
            n_jobs=1,
        )

    model.fit(X_arr, y_arr)
    x_next = np.asarray([_build_lag_features(train_series, n, target_month_num)], dtype=float)
    pred = float(model.predict(x_next)[0])
    return max(0.0, pred)


def _compute_regression_metrics(actuals: List[float], preds: List[float]) -> Dict[str, float]:
    y_true = np.asarray(actuals, dtype=float)
    y_pred = np.asarray(preds, dtype=float)
    abs_err = np.abs(y_true - y_pred)
    mae = float(np.mean(abs_err))
    rmse = float(np.sqrt(np.mean((y_true - y_pred) ** 2)))

    # Avoid division by zero in MAPE if a historical month has zero closed revenue
    nonzero_mask = y_true > 1e-6
    if np.any(nonzero_mask):
        mape = float(np.mean(abs_err[nonzero_mask] / y_true[nonzero_mask]) * 100.0)
    else:
        mape = 0.0

    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "mape": round(mape, 2),
    }


class SalesForecastingService:
    """
    Phase 3: ML Time-Series Sales & Revenue Forecasting Service.
    Compares Moving Average, Exponential Smoothing, Random Forest Regression, and
    LightGBM Regression using 6-fold rolling-origin validation (zero future leakage).
    """

    def extract_monthly_revenue_from_db(
        self,
        db: Session,
        current_user: Optional[User] = None,
    ) -> Dict[str, Any]:
        """
        Aggregates monthly won revenue and open weighted pipeline directly from Deal records.
        """
        query = db.query(Deal)
        if current_user is not None:
            role = (current_user.role or "").lower()
            if "admin" not in role and "manager" not in role and "lead" not in role and not getattr(current_user, "is_super_admin", False):
                query = query.filter(Deal.owner_id == current_user.id)

        deals = query.all()

        monthly_won: Dict[str, float] = defaultdict(float)
        monthly_count: Dict[str, int] = defaultdict(int)
        open_pipeline_total = 0.0
        weighted_pipeline_total = 0.0
        open_deals_count = 0

        for d in deals:
            if d.outcome == "won":
                ref_dt = d.closed_at or d.updated_at or d.created_at
                if ref_dt is not None:
                    ym = ref_dt.strftime("%Y-%m")
                    monthly_won[ym] += float(d.amount or 0.0)
                    monthly_count[ym] += 1
            elif d.outcome == "open":
                amt = float(d.amount or 0.0)
                prob = float(d.probability or 0.0)
                open_pipeline_total += amt
                weighted_pipeline_total += amt * (prob / 100.0 if prob > 1.0 else prob)
                open_deals_count += 1

        if not monthly_won:
            return {
                "monthly_series": [],
                "open_pipeline_value": round(open_pipeline_total, 2),
                "weighted_pipeline_value": round(weighted_pipeline_total, 2),
                "open_deals_count": open_deals_count,
                "total_deals_scanned": len(deals),
            }

        sorted_keys = sorted(monthly_won.keys())
        start_y, start_m = map(int, sorted_keys[0].split("-"))
        end_y, end_m = map(int, sorted_keys[-1].split("-"))

        contiguous: List[Dict[str, Any]] = []
        cy, cm = start_y, start_m
        while (cy, cm) <= (end_y, end_m):
            ym = _month_str(cy, cm)
            contiguous.append({
                "month": ym,
                "actual_revenue": round(monthly_won.get(ym, 0.0), 2),
                "deal_count": monthly_count.get(ym, 0),
            })
            cy, cm = _add_months(cy, cm, 1)

        return {
            "monthly_series": contiguous,
            "open_pipeline_value": round(open_pipeline_total, 2),
            "weighted_pipeline_value": round(weighted_pipeline_total, 2),
            "open_deals_count": open_deals_count,
            "total_deals_scanned": len(deals),
        }

    def run_forecast(
        self,
        monthly_series: List[Dict[str, Any]],
        horizon_months: int = 6,
        open_pipeline_value: float = 0.0,
        weighted_pipeline_value: float = 0.0,
        open_deals_count: int = 0,
    ) -> Dict[str, Any]:
        """
        Runs 6-fold rolling-origin validation across Moving Average, Exponential Smoothing,
        Random Forest Regression, and LightGBM Regression, selects the lowest-RMSE model,
        and generates multi-month forecasts with empirical confidence intervals.
        """
        n_months = len(monthly_series)
        total_historical = round(sum(row["actual_revenue"] for row in monthly_series), 2)

        if n_months < MIN_REQUIRED_MONTHS:
            return {
                "status": "insufficient_data",
                "message": (
                    f"Insufficient historical data for 6-fold rolling-origin ML forecasting: "
                    f"found {n_months} historical month(s), minimum {MIN_REQUIRED_MONTHS} continuous monthly periods required."
                ),
                "historical_months_count": n_months,
                "minimum_required_months": MIN_REQUIRED_MONTHS,
                "historical_revenue": monthly_series,
                "total_historical_revenue": total_historical,
                "open_pipeline_value": open_pipeline_value,
                "weighted_pipeline_value": weighted_pipeline_value,
                "open_deals_count": open_deals_count,
                "predicted_revenue": None,
                "monthly_forecast": [],
                "actual_vs_predicted": [],
                "confidence_interval": None,
                "selected_model": None,
                "model_evaluation": {},
            }

        values = [float(r["actual_revenue"]) for r in monthly_series]
        months_str = [r["month"] for r in monthly_series]
        month_nums = [int(m.split("-")[1]) for m in months_str]

        # 6-fold rolling-origin evaluation on last 6 months (zero future leakage)
        first_cutoff = n_months - ROLLING_FOLDS
        model_names = [
            "Moving Average",
            "Exponential Smoothing",
            "Random Forest Regression",
            "LightGBM Regression",
        ]
        fold_preds: Dict[str, List[float]] = {m: [] for m in model_names}
        fold_actuals: List[float] = []
        fold_months: List[str] = []

        for cutoff in range(first_cutoff, n_months):
            train_vals = values[:cutoff]
            train_mnums = month_nums[:cutoff]
            target_mnum = month_nums[cutoff]

            fold_actuals.append(values[cutoff])
            fold_months.append(months_str[cutoff])

            fold_preds["Moving Average"].append(
                max(0.0, _moving_average_predict(train_vals))
            )
            fold_preds["Exponential Smoothing"].append(
                max(0.0, _exponential_smoothing_predict(train_vals))
            )
            fold_preds["Random Forest Regression"].append(
                _ml_regression_predict(train_vals, train_mnums, target_mnum, "random_forest")
            )
            fold_preds["LightGBM Regression"].append(
                _ml_regression_predict(train_vals, train_mnums, target_mnum, "lightgbm")
            )

        evaluations: Dict[str, Dict[str, Any]] = {}
        best_model = model_names[0]
        best_score = (float("inf"), float("inf"))  # (rmse, mape)

        for name in model_names:
            metrics = _compute_regression_metrics(fold_actuals, fold_preds[name])
            metrics["folds_evaluated"] = ROLLING_FOLDS
            evaluations[name] = metrics
            key = (metrics["rmse"], metrics["mape"])
            if key < best_score:
                best_score = key
                best_model = name

        # Empirical residual std from the winning model's rolling-origin errors (80% CI z=1.2816)
        winner_fold_preds = fold_preds[best_model]
        residuals = np.asarray(fold_actuals, dtype=float) - np.asarray(winner_fold_preds, dtype=float)
        residual_std = float(np.std(residuals, ddof=1)) if len(residuals) > 1 else float(evaluations[best_model]["rmse"])
        z_80 = 1.2816

        actual_vs_predicted = [
            {
                "month": m,
                "actual": round(a, 2),
                "predicted": round(p, 2),
                "error": round(a - p, 2),
            }
            for m, a, p in zip(fold_months, fold_actuals, winner_fold_preds)
        ]

        # Multi-step recursive forecast strictly from full historical values
        last_y, last_m = map(int, months_str[-1].split("-"))
        ext_vals = list(values)
        ext_mnums = list(month_nums)
        monthly_forecast: List[Dict[str, Any]] = []

        for step in range(1, horizon_months + 1):
            fy, fm = _add_months(last_y, last_m, step)
            f_label = _month_str(fy, fm)

            if best_model == "Moving Average":
                next_pred = max(0.0, _moving_average_predict(ext_vals))
            elif best_model == "Exponential Smoothing":
                next_pred = max(0.0, _exponential_smoothing_predict(ext_vals))
            elif best_model == "Random Forest Regression":
                next_pred = _ml_regression_predict(ext_vals, ext_mnums, fm, "random_forest")
            else:
                next_pred = _ml_regression_predict(ext_vals, ext_mnums, fm, "lightgbm")

            # Uncertainty grows mildly with forecast horizon sqrt(step)
            band = z_80 * residual_std * math.sqrt(step)
            lower = max(0.0, next_pred - band)
            upper = max(lower, next_pred + band)

            monthly_forecast.append({
                "month": f_label,
                "predicted_revenue": round(next_pred, 2),
                "lower_bound": round(lower, 2),
                "upper_bound": round(upper, 2),
            })

            ext_vals.append(next_pred)
            ext_mnums.append(fm)

        predicted_total = round(sum(f["predicted_revenue"] for f in monthly_forecast), 2)
        lower_total = round(sum(f["lower_bound"] for f in monthly_forecast), 2)
        upper_total = round(sum(f["upper_bound"] for f in monthly_forecast), 2)

        return {
            "status": "ready",
            "message": f"Generated {horizon_months}-month forecast using {best_model} selected via {ROLLING_FOLDS}-fold rolling-origin validation.",
            "historical_months_count": n_months,
            "minimum_required_months": MIN_REQUIRED_MONTHS,
            "historical_revenue": monthly_series,
            "total_historical_revenue": total_historical,
            "open_pipeline_value": open_pipeline_value,
            "weighted_pipeline_value": weighted_pipeline_value,
            "open_deals_count": open_deals_count,
            "predicted_revenue": predicted_total,
            "monthly_forecast": monthly_forecast,
            "actual_vs_predicted": actual_vs_predicted,
            "confidence_interval": {
                "level": "80%",
                "residual_std": round(residual_std, 2),
                "lower_total": lower_total,
                "upper_total": upper_total,
            },
            "selected_model": best_model,
            "model_evaluation": evaluations,
            "generated_at": datetime.utcnow().isoformat(),
        }

    def forecast_from_db(
        self,
        db: Session,
        current_user: Optional[User] = None,
        horizon_months: int = 6,
    ) -> Dict[str, Any]:
        extracted = self.extract_monthly_revenue_from_db(db, current_user=current_user)
        return self.run_forecast(
            monthly_series=extracted["monthly_series"],
            horizon_months=horizon_months,
            open_pipeline_value=extracted["open_pipeline_value"],
            weighted_pipeline_value=extracted["weighted_pipeline_value"],
            open_deals_count=extracted["open_deals_count"],
        )


sales_forecasting_service = SalesForecastingService()
