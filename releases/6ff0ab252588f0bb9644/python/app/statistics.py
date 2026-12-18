"""Independent OLS on raw 0..10 features; no catalog, web or persistence access."""
import numpy as np

ZERO_TOL = 1e-10
LOW_VARIATION = 0.1
CONDITION_WARNING = 1e8


def regress(features, responses, criteria, intercept=True):
    if type(intercept) is not bool:
        raise ValueError('Intercept muss ein boolescher Wert sein.')
    k = len(criteria)
    if not k:
        raise ValueError('Keine Kriterien in der Durchlaufgrundlage.')
    x = np.asarray(features, dtype=np.float64)
    y = np.asarray(responses, dtype=np.float64)
    if y.ndim != 1 or x.shape != (len(y), k):
        raise ValueError('Merkmalsmatrix und Antworten passen nicht zusammen.')
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError('Nicht endliche Werte in der Datengrundlage.')
    if np.any((x < 0) | (x > 10)) or np.any((y < -2) | (y > 2)):
        raise ValueError('Werte außerhalb der gültigen Skalen.')
    n = len(y)
    p = k + int(intercept)
    if not n:
        return {'status': 'empty', 'n': 0, 'parameters': p, 'criteria': [],
                'warnings': ['Keine bestätigten Antworten vorhanden.']}
    design = np.column_stack((np.ones(n), x)) if intercept else x
    rcond = float(np.finfo(np.float64).eps * max(n, p))
    try:
        beta, _, rank, singular = np.linalg.lstsq(design, y, rcond=rcond)
    except np.linalg.LinAlgError as exc:
        raise ValueError('Regression konnte numerisch nicht gelöst werden.') from exc
    residual = y - design @ beta
    sse = float(residual @ residual)
    denominator = float(np.sum((y - y.mean()) ** 2) if intercept else y @ y)
    r2 = None if denominator <= ZERO_TOL ** 2 * max(1, n) else float(1 - sse / denominator)
    rank = int(rank)
    condition = float(singular[0] / singular[-1]) if rank == p and singular[-1] > 0 else None
    weights = beta[1:] if intercept else beta
    constant = bool(np.ptp(y) <= ZERO_TOL)
    max_weight = float(np.max(np.abs(weights)))
    profile_available = not constant and max_weight > ZERO_TOL
    profile = weights / max_weight * 5 if profile_available else np.zeros(k)
    warnings = []
    if rank < p:
        warnings.append('Rangdefizientes Modell: Gewichte sind nicht eindeutig. Angezeigt wird die Minimum-Norm-Lösung.')
    if n <= p:
        warnings.append('Keine verbleibenden Freiheitsgrade bezogen auf die Parameteranzahl (n ≤ p).')
    if n < 5 * p:
        warnings.append('Wenige Antworten: weniger als fünf Antworten pro Modellparameter.')
    low = [c['name'] for c, deviation in zip(criteria, np.std(x, axis=0)) if deviation < LOW_VARIATION]
    if low:
        warnings.append('Sehr geringe Merkmalsvariation: ' + ', '.join(low) + '.')
    if constant:
        warnings.append('Alle Antworten sind identisch. Ein gerichtetes Präferenzprofil ist nicht belastbar; angezeigte Rohkoeffizienten mit Vorsicht interpretieren.')
    if condition is None or condition > CONDITION_WARNING:
        warnings.append('Schlechte Konditionierung: kleine Datenänderungen können die Gewichte stark verändern.')
    if not profile_available and not constant:
        warnings.append('Alle Kriteriengewichte sind numerisch null; die Profilwerte sind null.')
    return {'status': 'ok', 'n': n, 'parameters': p, 'rank': rank,
            'degrees_of_freedom': n - rank, 'rmse': float(np.sqrt(sse / n)),
            'r2': r2, 'r2_kind': 'centered' if intercept else 'uncentered',
            'intercept_enabled': intercept, 'intercept': float(beta[0]) if intercept else None,
            'condition_number': condition, 'singular_values': singular.tolist(),
            'rcond': rcond, 'rank_cutoff': float(singular[0] * rcond),
            'profile_available': profile_available, 'warnings': warnings,
            'criteria': [{**c, 'coefficient': float(w), 'relative': float(s)}
                         for c, w, s in zip(criteria, weights, profile)]}