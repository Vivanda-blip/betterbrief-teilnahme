"""Display-only projection, deliberately independent of regression inputs."""
import json
import math

DEFAULT_DISPLAY = {'mode': 'fixed', 'factor': 10.0, 'bound': 5.0}
RESPONSE_LABELS = {2: 'Ich mag es sehr', 1: 'Ich mag es', 0: 'Neutral',
                   -1: 'Ich mag es nicht', -2: 'Ich mag es gar nicht'}


def validate_display(value):
    if (type(value) is not dict or set(value) != set(DEFAULT_DISPLAY)
            or type(value['mode']) is not str or value['mode'] not in ('relative', 'fixed')):
        raise ValueError('Ungültige Darstellungseinstellung.')
    for key in ('factor', 'bound'):
        number = value[key]
        if type(number) not in (int, float) or not math.isfinite(number) or not 0.000001 <= number <= 1000000:
            raise ValueError('Faktor und Grenze müssen endliche Zahlen zwischen 0,000001 und 1000000 sein.')
    # Accept legacy presets and archives, but always use fixed scaling.
    return {**value, 'mode': 'fixed'}


def read_display(db):
    row = db.execute("SELECT value FROM settings WHERE key='analysis_display'").fetchone()
    return validate_display(json.loads(row[0])) if row else dict(DEFAULT_DISPLAY)


def project_display(data, settings):
    settings = validate_display(settings)
    bound = settings['bound']
    criteria = []
    for criterion in data.get('criteria', []):
        value = criterion['coefficient'] * settings['factor']
        criteria.append({**criterion, 'display_value': value,
                         'display_clipped': max(-bound, min(bound, value)),
                         'overflow': abs(value) > bound})
    return {**data, 'display': settings, 'display_bound': bound, 'criteria': criteria}