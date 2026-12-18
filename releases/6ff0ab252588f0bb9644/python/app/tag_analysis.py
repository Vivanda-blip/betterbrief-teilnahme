"""Descriptive tag counts on immutable answered images. No regression changes."""


def analyse_tags(snapshot, answers, run_id):
    taxonomy = snapshot.get('tag_taxonomy')
    if not taxonomy:
        return {'status': 'unavailable', 'message': 'Dieser Durchlauf enthält keine eingefrorene Tag-Grundlage.'}
    rows = []
    for i, p in enumerate(snapshot['posters']):
        if p['id'] not in answers:
            continue
        annotation = (p.get('tag_data') or {}).get('annotation')
        usable = annotation and annotation['status'] in ('reviewed', 'needs_review')
        present = {t for tags in annotation['tags'].values() for t in tags} if usable else set()
        unknown = {t['tag_id'] for t in annotation['uncertain_tags']} if usable else {t['id'] for t in taxonomy}
        answer = answers[p['id']]
        rows.append({'id': p['id'], 'title': p['title'], 'answer': answer,
                     'image_url': f'/api/run/{run_id}/images/{i}',
                     'present': present, 'unknown': unknown, 'usable': bool(usable)})

    def summary(ids):
        known = [r for r in rows if not r['unknown'].intersection(ids)]
        matches = [r for r in known if set(ids) <= r['present']]
        groups = []
        for name, values in [('Negativ', (-2, -1)), ('Neutral', (0,)), ('Positiv', (1, 2))]:
            base = [r for r in known if r['answer'] in values]
            count = sum(set(ids) <= r['present'] for r in base)
            groups.append({'name': name, 'count': count, 'known': len(base),
                           'percent': 100 * count / len(matches) if matches else None})
        return {'ids': list(ids), 'count': len(matches), 'known': len(known),
                'unknown': len(rows) - len(known),
                'percent': 100 * len(matches) / len(known) if known else None,
                'mean': sum(r['answer'] for r in matches) / len(matches) if matches else None,
                'small_sample': len(matches) < 5, 'groups': groups,
                'poster_ids': [r['id'] for r in matches]}

    tags = [{**t, **summary([t['id']])} for t in taxonomy]
    eligible = [t for t in tags if t['count'] >= 5]
    positive = sorted((t for t in eligible if t['mean'] > 0),
                      key=lambda t: (-t['mean'], -t['count'], t['name']))[:5]
    negative = sorted((t for t in eligible if t['mean'] < 0),
                      key=lambda t: (t['mean'], -t['count'], t['name']))[:5]
    return {'status': 'ok', 'answered': len(rows), 'total': len(snapshot['posters']),
            'usable': sum(r['usable'] for r in rows), 'tags': tags,
            'positive': positive, 'negative': negative,
            'posters': [{k: r[k] for k in ('id', 'title', 'answer', 'image_url')} for r in rows],
            'enriched_at': snapshot.get('tags_enriched_at')}