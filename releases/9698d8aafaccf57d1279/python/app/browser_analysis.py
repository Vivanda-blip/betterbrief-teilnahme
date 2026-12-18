"""Pure participant analysis shared by the static browser build and Python tests."""
from .display import RESPONSE_LABELS, project_display
from .preference_summary import summarize_preferences
from .statistics import regress
from .tag_analysis import analyse_tags


def browser_analysis(snapshot, answers, run_id, finished_at, display, intercept=True):
    answered = [p for p in snapshot['posters'] if p['id'] in answers]
    features = [[p['values'][c['id']] for c in snapshot['criteria']] for p in answered]
    if not answered:
        import numpy as np
        features = np.empty((0, len(snapshot['criteria'])))
    result = regress(features, [answers[p['id']] for p in answered], snapshot['criteria'], intercept)
    tags = analyse_tags(snapshot, answers, run_id)
    images = {p['id']: p['image_url'] for p in snapshot['posters']}
    for poster in tags.get('posters', []):
        poster['image_url'] = images[poster['id']]
    entries = [{key: p[key] for key in ('id', 'title', 'image_url', 'catalog_position')}
               | {'run_position': i, 'answer': answers.get(p['id'])}
               for i, p in enumerate(snapshot['posters'])]
    groups = [{'value': value, 'label': label,
               'posters': [p for p in entries if p['answer'] == value]}
              for value, label in [*RESPONSE_LABELS.items(), (None, 'Übersprungen / unbeantwortet')]]
    data = project_display({**result, 'run_id': run_id, 'finished_at': finished_at,
                            'total': len(entries), 'intercept_enabled': intercept,
                            'answer_groups': groups, 'catalog_order_available': True,
                            'tag_analysis': tags}, display)
    data['preference_summary'] = summarize_preferences(data, features)
    return data