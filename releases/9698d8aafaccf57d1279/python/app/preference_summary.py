"""Deterministic editorial summary of existing OLS and descriptive tag results.

No fitting, normalization, inference tests, persistence or network access.
Thresholds prioritize text only; they do not establish significance or certainty.
"""
import math
from statistics import pstdev

from .statistics import CONDITION_WARNING, LOW_VARIATION

RULES = {
    'coefficient_factor': 10, 'main_threshold': 2.5, 'additional_threshold': 2.0,
    'tag_minimum': 5, 'positive_tag_threshold': 0.5, 'negative_tag_threshold': -0.5,
    'maximum_positive_tags': 3, 'maximum_negative_tags': 2,
    'maximum_criteria': 3,
    'fallback': 'highest_absolute_if_none_reaches_threshold',
    'always_show_four_cards': True,
}
METHOD = (
    'Die Kurzfassung beschreibt explorative lineare Zusammenhänge innerhalb dieses Durchlaufs, '
    'keine Persönlichkeit, Ursachen oder gesicherten Vorlieben. Für die Textauswahl gilt immer β × 10, '
    'unabhängig von Diagrammfaktor und Balkengrenze. Genannt werden höchstens drei '
    'Kriterienrichtungen ab |β × 10| = 2,0, absteigend nach Betrag; ab 2,5 vorrangig in der Überschrift. '
    'Das Vorzeichen bestimmt den Pol: negativ links, positiv rechts; beide Seiten werden gleichberechtigt berücksichtigt. '
    'Erreicht kein Betrag 2,0, wird ausschließlich die Richtung mit dem größten von null verschiedenen Betrag '
    'genannt, ohne daraus eine schwache oder starke Präferenz abzuleiten. '
    'Die Qualitätsprüfungen bleiben auch für diese Ersatzregel aktiv. '
    'Diese Grenzen sind redaktionelle Auswahlregeln, keine '
    'Signifikanzgrenzen oder absoluten Präferenzstärken. Ein kleiner Koeffizient belegt weder '
    'Gleichgültigkeit noch eine Vorliebe für die Skalenmitte. Die Regression betrachtet die Kriterien '
    'gemeinsam; Kombinationen im Text behaupten keine Wechselwirkungen. Die Antwortskala ist ordinal, '
    'das Modell behandelt ihre Abstände vereinfachend als gleich. Modelldiagnosen sind keine '
    'Validierung an neuen Bildern. Tags werden getrennt nach Durchschnittsbewertung ausgewählt: '
    'mindestens fünf sicher zugeordnete, beantwortete Poster und ein Durchschnitt ab +0,5 bzw. '
    'bis −0,5. Auch das sind keine statistischen Nachweise; mehrere Tags können dieselben Bilder beschreiben.'
)

# Match the frozen name AND poles, not installation-specific UUIDs. Changed poles
# must never inherit an interpretation for an older version of a criterion.
PHRASES = {
    ('Gestaltungsdichte', 'Minimalistisch', 'Maximalistisch'): ('minimalistische, reduzierte Gestaltung', 'maximalistische, detailreiche Gestaltung'),
    ('Farbigkeit', 'Monochrom', 'Bunt'): ('einfarbige Farbgestaltung', 'bunte, vielfältige Farbgestaltung'),
    ('Gestaltungsschwerpunkt', 'Typografie', 'Motiv'): ('typografiebetonte Gestaltung', 'motivbetonte Gestaltung'),
    ('Darstellungsart', 'Grafisch', 'Realistisch'): ('grafische Darstellung', 'realistische Darstellung'),
    ('Farbsättigung', 'Entsättigt', 'Gesättigt'): ('zurückhaltende, entsättigte Farben', 'kräftige, gesättigte Farben'),
    ('Helligkeit', 'Hell', 'Dunkel'): ('helle Gestaltung', 'dunkle Gestaltung'),
    ('Räumlichkeit', 'Zweidimensional', 'Räumlich'): ('zweidimensionale Gestaltung', 'räumliche Gestaltung'),
    ('Dynamik', 'Statisch', 'Dynamisch'): ('statische, ruhige Gestaltung', 'dynamische, bewegte Gestaltung'),
    ('Formsprache', 'Hart/Kantig', 'Weich/Rund'): ('harte, kantige Formen', 'weiche, runde Formen'),
    ('Oberfläche', 'Glatt', 'Texturiert'): ('glatte Oberflächen', 'texturierte Oberflächen'),
    ('Typografische Gestaltung', 'Konventionell', 'Experimentell'): ('konventionelle Typografie', 'experimentelle Typografie'),
    ('Kontrast', 'Kontrastarm', 'Kontrastreich'): ('kontrastarme Gestaltung', 'kontrastreiche Gestaltung'),
    ('Freiraum', 'Wenig Weißraum', 'Viel Weißraum'): ('wenig Freiraum', 'viel Freiraum'),
}

# Stable semantic keys, independent of installation UUIDs and future filenames.
# No assets are registered yet. Only exact frozen names AND poles may use a key.
ILLUSTRATION_KEYS = {
    'Gestaltungsdichte': 'density', 'Farbigkeit': 'colorfulness',
    'Gestaltungsschwerpunkt': 'design-focus', 'Darstellungsart': 'representation',
    'Farbsättigung': 'saturation', 'Helligkeit': 'brightness',
    'Räumlichkeit': 'spatiality', 'Dynamik': 'dynamics', 'Formsprache': 'shape',
    'Oberfläche': 'surface', 'Typografische Gestaltung': 'typography',
    'Kontrast': 'contrast', 'Freiraum': 'whitespace',
}


def illustration_plan(selected):
    """Prepare ordered metadata only; never invent filenames or render missing assets."""
    items = []
    for position, source in enumerate(selected, 1):
        frozen_key = tuple(source[key] for key in ('name', 'left_pole', 'right_pole'))
        asset_key = ILLUSTRATION_KEYS[source['name']] if frozen_key in PHRASES else None
        items.append({**source, 'position': position, 'asset_key': asset_key,
                      'image': None, 'asset_status': 'pending' if asset_key else 'unmapped'})
    return {'version': 1, 'items': items,
            'composition': {0: 'none', 1: 'single', 2: 'diptych', 3: 'triptych'}[len(items)],
            'renderable': False}


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def joined(items):
    return items[0] if len(items) == 1 else ', '.join(items[:-1]) + ' und ' + items[-1]


def criterion_evidence(criterion):
    coefficient = criterion['coefficient']
    side = 'right' if coefficient > 0 else 'left'
    pole = criterion[f'{side}_pole']
    phrases = PHRASES.get(tuple(criterion[key] for key in ('name', 'left_pole', 'right_pole')))
    phrase = phrases[int(side == 'right')] if phrases else f'„{pole}“ ({criterion["name"]})'
    score = coefficient * RULES['coefficient_factor']
    return {'kind': 'criterion', 'id': criterion['id'], 'version': criterion.get('version'),
            'name': criterion['name'], 'left_pole': criterion['left_pole'],
            'right_pole': criterion['right_pole'], 'pole': pole, 'side': side,
            'coefficient': coefficient, 'interpretation_value': score, 'phrase': phrase,
            'priority': 'main' if abs(score) >= RULES['main_threshold'] else 'additional'}


def quality(data, criteria, features):
    """Fail closed when a directional interpretation cannot be supported."""
    reasons, excluded = [], set()
    if data.get('status') != 'ok' or not criteria:
        return 'unavailable', ['Es liegt noch keine auswertbare abgeschlossene Bewertung vor.'], excluded
    keys = ('n', 'parameters', 'rank', 'degrees_of_freedom', 'condition_number', 'r2')
    if any(not finite(data.get(key)) for key in keys):
        reasons.append('Die Modelldiagnosen sind unvollständig oder erlauben keine gerichtete Interpretation.')
    else:
        if data['rank'] < data['parameters']:
            reasons.append('Die Kriteriengewichte sind rechnerisch nicht eindeutig bestimmbar.')
        if data['n'] <= data['parameters'] or data['degrees_of_freedom'] <= 0:
            reasons.append('Für eine gerichtete Beschreibung fehlen ausreichend unabhängige Antworten.')
        if data['condition_number'] > CONDITION_WARNING or data['condition_number'] <= 0:
            reasons.append('Die Kriteriengewichte können schon auf kleine Datenänderungen empfindlich reagieren.')
        if data['r2'] <= 0:
            reasons.append('Das Modell liefert keine ausreichende Anpassung für eine gerichtete Kurzbeschreibung.')
    if data.get('profile_available') is not True:
        reasons.append('Die Antworten ergeben kein auswertbares gerichtetes Kriterienprofil.')
    if data.get('intercept_enabled') is not True:
        reasons.append('Ohne Intercept wird hier vorsichtshalber keine gerichtete Kurzbeschreibung erzeugt.')
    if features is not None:
        try:
            if len(features) != data.get('n') or any(len(row) != len(criteria) for row in features):
                raise ValueError('Feature dimensions do not match')
            if any(not finite(v) for row in features for v in row):
                raise ValueError('Nonfinite feature')
            excluded = {c['id'] for i, c in enumerate(criteria)
                        if not features or pstdev(row[i] for row in features) < LOW_VARIATION}
        except (ValueError, TypeError):
            reasons.append('Die Merkmalsvariation lässt sich nicht zuverlässig prüfen.')
    elif any('Merkmalsvariation' in str(w) for w in data.get('warnings', [])):
        reasons.append('Für Kriterien mit geringer Variation fehlen einzeln prüfbare Angaben.')
    if reasons:
        return 'limited', reasons, excluded
    if data['n'] < 5 * data['parameters']:
        return 'cautious', ['Es liegen weniger als fünf Antworten pro Modellparameter vor; die beschriebenen Richtungen sind besonders vorläufig.'], excluded
    return 'exploratory', [], excluded


def tag_evidence(tag):
    return {'kind': 'tag', 'id': tag['id'], 'name': tag['name'], 'count': tag['count'],
            'mean': tag['mean'], 'poster_ids': list(tag.get('poster_ids', []))}


def summarize_preferences(data, features=None):
    """Return text with per-statement source records; never mutate input data."""
    data = data if isinstance(data, dict) else {}
    criteria = data.get('criteria') or []
    valid = [c for c in criteria if isinstance(c, dict) and finite(c.get('coefficient'))
             and all(isinstance(c.get(key), str) and c[key].strip()
                     for key in ('id', 'name', 'left_pole', 'right_pole'))]
    status, reasons, excluded = quality(data, valid, features)
    if len(valid) != len(criteria) or len({c['id'] for c in valid}) != len(valid):
        status = 'limited'
        reasons.append('Einzelne Kriterienwerte oder Zuordnungen sind unvollständig.')
    statements = []

    def add(rule, text, evidence=(), state='selected', empty_reason=None):
        statements.append({'rule': rule, 'text': text, 'evidence': list(evidence),
                           'state': state, 'empty_reason': empty_reason})

    candidates = []
    fallback = False
    if status in ('exploratory', 'cautious'):
        directions = [criterion_evidence(c) for c in valid if c['id'] not in excluded and c['coefficient'] != 0]
        directions.sort(key=lambda c: (-abs(c['interpretation_value']), c['name'], c['id']))
        candidates = [c for c in directions if abs(c['interpretation_value']) >= RULES['additional_threshold']]
        if not candidates and directions:
            candidates = [{**directions[0], 'priority': 'fallback'}]
            fallback = True
    # Distinct poles/phrases cannot appear repeatedly because of renamed duplicates.
    unique = []
    for candidate in candidates:
        if candidate['phrase'].casefold() not in {c['phrase'].casefold() for c in unique}:
            unique.append(candidate)
    selected = unique[:RULES['maximum_criteria']]
    selected_ids = {c['id'] for c in selected}
    visualization = illustration_plan(selected)
    main = [c for c in selected if c['priority'] == 'main']
    lead = main or selected[:2]
    headline = 'Deine Bewertungen im Überblick'
    if lead:
        description = joined([c['phrase'] for c in lead])
        headline = description[0].upper() + description[1:]
        if fallback:
            add('main_directions', 'Deine stärkste Tendenz: ' + selected[0]['phrase']
                + '. Diese Richtung hebt sich innerhalb deines Kriterienprofils am ehesten ab.',
                selected, state='fallback')
        else:
            add('main_directions', 'In deinen Bewertungen fallen besonders folgende Richtungen positiv auf: '
                + joined([c['phrase'] for c in selected]) + '.', selected)
    elif status in ('limited', 'unavailable'):
        add('main_directions', 'In deinen Bewertungen zeigt sich noch keine klare Gestaltungsrichtung. '
            'Die Kriteriengewichte lassen sich für diese Kurzbeschreibung noch nicht zuverlässig interpretieren.'
            if status == 'limited' else 'Bewerte zuerst einige Poster, um deinen visuellen Eindruck zu entdecken.',
            state='empty', empty_reason='limited_model' if status == 'limited' else 'unavailable')
    else:
        add('main_directions', 'Keine von null verschiedene auswertbare Kriterienrichtung für die Kurzbeschreibung vorhanden.',
            state='empty', empty_reason='no_direction')

    tags = data.get('tag_analysis') or {}
    eligible = []
    if data.get('status') == 'ok' and tags.get('status') == 'ok':
        seen = set()
        for tag in tags.get('tags', []):
            if (not isinstance(tag, dict) or not isinstance(tag.get('id'), str)
                    or not isinstance(tag.get('name'), str) or not tag['name'].strip()
                    or type(tag.get('count')) is not int or tag['count'] < RULES['tag_minimum']
                    or not finite(tag.get('mean')) or not -2 <= tag['mean'] <= 2
                    or tag.get('small_sample') is True or tag['id'] in seen):
                continue
            seen.add(tag['id'])
            eligible.append(tag)
    for direction, limit, threshold in [
            ('positive', RULES['maximum_positive_tags'], RULES['positive_tag_threshold']),
            ('negative', RULES['maximum_negative_tags'], RULES['negative_tag_threshold'])]:
        selected = [t for t in eligible if (t['mean'] >= threshold if direction == 'positive' else t['mean'] <= threshold)]
        selected.sort(key=lambda t: ((-t['mean'] if direction == 'positive' else t['mean']), -t['count'], t['name'], t['id']))
        selected = selected[:limit]
        if selected:
            adjective = 'positiv' if direction == 'positive' else 'negativ'
            add(f'{direction}_tags', 'Poster mit '
                + ('dem Merkmal ' if len(selected) == 1 else 'den Merkmalen ')
                + joined([f'„{t["name"]}“' for t in selected])
                + f' hast du im Durchschnitt eher {adjective} bewertet.',
                [tag_evidence(t) for t in selected])
        else:
            if data.get('status') != 'ok' or tags.get('status') != 'ok':
                text = 'Für diese Übersicht liegt noch keine auswertbare Merkmalsgrundlage vor.'
                reason = 'unavailable'
            elif not eligible:
                text = 'Noch zu wenig auswertbare Daten: Kein Merkmal kommt auf mindestens fünf sicher zugeordneten, bewerteten Bildern vor.'
                reason = 'insufficient_data'
            else:
                text = ('Keine deutlich beliebten Bildmerkmale innerhalb der Auswahlgrenzen festgestellt.'
                        if direction == 'positive' else
                        'Keine deutlich weniger beliebten Bildmerkmale innerhalb der Auswahlgrenzen festgestellt.')
                reason = 'no_matches'
            add(f'{direction}_tags', text, state='empty', empty_reason=reason)
    if status in ('exploratory', 'cautious'):
        weak = sorted([c for c in valid if c['id'] not in excluded and c['id'] not in selected_ids
                       and abs(c['coefficient'] * 10) < 2],
                      key=lambda c: (abs(c['coefficient']), c['name'], c['id']))[:2]
        if weak:
            add('less_distinct', 'Bei ' + joined([c['name'] for c in weak])
                + ' zeigt sich in deinen Bewertungen keine besondere Präferenz.',
                [{**criterion_evidence(c), 'priority': 'not_highlighted', 'pole': None, 'side': None, 'phrase': None} for c in weak])
        else:
            add('less_distinct', 'Keine weiteren Kriterien mit kleinen Gewichten innerhalb der Auswahlgrenzen vorhanden. '
                'Daraus folgt keine gesicherte Vorliebe für die übrigen Kriterien.',
                state='empty', empty_reason='no_matches')
    else:
        add('less_distinct', 'Die Kriteriengewichte lassen sich noch nicht zuverlässig einordnen. '
            'Das ist nicht gleichbedeutend mit einer fehlenden Vorliebe.', state='empty',
            empty_reason='limited_model' if status == 'limited' else 'unavailable')
    if excluded:
        reasons.append('Kriterien mit sehr geringer Variation werden nicht als Gestaltungstendenzen beschrieben.')
    return {'version': 4, 'title': 'Dein visueller Eindruck', 'headline': headline,
            'selection_mode': 'fallback' if fallback else 'threshold' if lead else 'none',
            'headline_title': 'Deine stärkste Tendenz:' if fallback else
                'Dein visueller Charakter zeigt sich besonders durch:' if lead else 'Deine Bewertungen im Überblick',
            'criterion_visualization': visualization,
            'headline_evidence': lead, 'status': status, 'statements': statements,
            'limitations': reasons, 'excluded_criterion_ids': sorted(excluded),
            'rules': dict(RULES), 'method': METHOD}