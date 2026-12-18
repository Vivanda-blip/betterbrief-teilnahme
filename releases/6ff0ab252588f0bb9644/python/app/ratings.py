"""Versioned integer ratings; missing values are never imputed."""
import json
import uuid
from datetime import datetime, timezone

START_CRITERIA = [
    ('density', 'Gestaltungsdichte', 'Minimalistisch', 'Maximalistisch'),
    ('color', 'Farbigkeit', 'Monochrom', 'Bunt'),
    ('focus', 'Gestaltungsschwerpunkt', 'Typografie', 'Motiv'),
    ('style', 'Darstellungsart', 'Grafisch', 'Realistisch'),
]


class Conflict(ValueError):
    pass


class RatingsMixin:
    def init_ratings(self):
        with self.connect() as db:
            columns = {r[1] for r in db.execute('PRAGMA table_info(criteria)')}
            if 'active' not in columns:
                db.execute('ALTER TABLE criteria ADD COLUMN active INTEGER NOT NULL DEFAULT 1')
            db.executescript('''
                CREATE TABLE IF NOT EXISTS criterion_versions (
                    criterion_id TEXT NOT NULL, version INTEGER NOT NULL,
                    name TEXT NOT NULL, left_pole TEXT NOT NULL, right_pole TEXT NOT NULL,
                    PRIMARY KEY(criterion_id,version));
                CREATE TABLE IF NOT EXISTS ratings (
                    poster_id TEXT NOT NULL, criterion_id TEXT NOT NULL, version INTEGER NOT NULL,
                    checksum TEXT NOT NULL, value INTEGER NOT NULL
                    CHECK(typeof(value)='integer' AND value BETWEEN 0 AND 10),
                    source TEXT NOT NULL, updated_at TEXT NOT NULL,
                    PRIMARY KEY(poster_id,criterion_id,version,checksum));
                CREATE TABLE IF NOT EXISTS rating_revisions (
                    poster_id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0);
                CREATE TABLE IF NOT EXISTS poster_reviews (
                    poster_id TEXT PRIMARY KEY, signature TEXT NOT NULL, reviewed_at TEXT NOT NULL);
            ''')
            if not db.execute("SELECT 1 FROM settings WHERE key='criteria_initialized'").fetchone():
                for cid, name, left, right in START_CRITERIA:
                    db.execute('INSERT OR IGNORE INTO criteria VALUES (?,?,?,?,1,1)', (cid, name, left, right))
                db.execute("INSERT INTO settings VALUES ('criteria_initialized','1')")
            db.execute('INSERT OR IGNORE INTO criterion_versions SELECT id,version,name,left_pole,right_pole FROM criteria')

    def criteria(self):
        with self.connect() as db:
            return [dict(r) for r in db.execute('SELECT * FROM criteria ORDER BY rowid')]

    def change_criterion(self, cid, name, left_pole, right_pole, active, expected_version=None, expected_active=None):
        texts = [v.strip() for v in (name, left_pole, right_pole)]
        if any(not v or len(v) > 100 for v in texts):
            raise ValueError('Name und Pole müssen zwischen 1 und 100 Zeichen enthalten.')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            old = db.execute('SELECT * FROM criteria WHERE id=?', (cid,)).fetchone() if cid else None
            if cid and not old:
                raise KeyError('Kriterium nicht gefunden.')
            if old and (old['version'] != expected_version or bool(old['active']) != expected_active):
                raise Conflict('Kriterium wurde zwischenzeitlich geändert. Bitte neu laden.')
            cid = cid or str(uuid.uuid4())
            version = old['version'] if old else 1
            if old and texts != [old['name'], old['left_pole'], old['right_pole']]:
                version = db.execute('SELECT COALESCE(MAX(version),0)+1 FROM criterion_versions WHERE criterion_id=?', (cid,)).fetchone()[0]
            db.execute('INSERT INTO criteria VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,left_pole=excluded.left_pole,right_pole=excluded.right_pole,version=excluded.version,active=excluded.active',
                       (cid, *texts, version, int(active)))
            db.execute('INSERT OR IGNORE INTO criterion_versions VALUES (?,?,?,?,?)', (cid, version, *texts))
        return cid

    @staticmethod
    def signature(checksum, criteria):
        return json.dumps([checksum, sorted((c['id'], c['version']) for c in criteria if c['active'])])

    def rating_state(self, poster_id):
        with self.connect() as db:
            poster = db.execute('SELECT * FROM posters WHERE id=?', (poster_id,)).fetchone()
            if not poster:
                raise KeyError('Poster nicht gefunden.')
            criteria = [dict(r) for r in db.execute('SELECT * FROM criteria ORDER BY rowid')]
            rows = {r['criterion_id']: dict(r) for r in db.execute('''SELECT r.* FROM ratings r
                    JOIN criteria c ON c.id=r.criterion_id AND c.version=r.version
                    WHERE r.poster_id=? AND r.checksum=?''', (poster_id, poster['checksum']))}
            revision = db.execute('SELECT revision FROM rating_revisions WHERE poster_id=?', (poster_id,)).fetchone()
            review = db.execute('SELECT signature FROM poster_reviews WHERE poster_id=?', (poster_id,)).fetchone()
            image_changed = db.execute('SELECT 1 FROM image_changes WHERE poster_id=?', (poster_id,)).fetchone()
        active = [c for c in criteria if c['active']]
        valid = sum(c['id'] in rows for c in active)
        complete = bool(active) and valid == len(active)
        return {'poster_id': poster_id, 'checksum': poster['checksum'], 'revision': revision[0] if revision else 0,
                'criteria': criteria, 'values': {cid: row['value'] for cid, row in rows.items()},
                'sources': {cid: row['source'] for cid, row in rows.items()},
                'rated': valid, 'required': len(active), 'eligible': complete,
                'image_changed': bool(image_changed),
                'reviewed': bool(complete and review and review[0] == self.signature(poster['checksum'], criteria))}

    def rating_summaries(self):
        result = {}
        for poster in self.posters():
            state = self.rating_state(poster['id'])
            result[poster['id']] = {key: state[key] for key in ('rated', 'required', 'eligible', 'reviewed', 'values', 'sources', 'revision', 'checksum', 'image_changed')}
        return result

    def save_ratings(self, poster_id, checksum, revision, versions, values, reviewed=False, source='manual', only_missing=False):
        if source not in {'manual', 'ai'}:
            raise ValueError('Unbekannte Bewertungsquelle.')
        if any(v is not None and (type(v) is not int or not 0 <= v <= 10) for v in values.values()):
            raise ValueError('Bewertungen müssen ganze Zahlen von 0 bis 10 oder leer sein.')
        now = datetime.now(timezone.utc).isoformat()
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            poster = db.execute('SELECT checksum FROM posters WHERE id=?', (poster_id,)).fetchone()
            if not poster:
                raise KeyError('Poster nicht gefunden.')
            criteria = [dict(r) for r in db.execute('SELECT * FROM criteria ORDER BY rowid')]
            current_versions = {c['id']: c['version'] for c in criteria if c['active']}
            rev = db.execute('SELECT revision FROM rating_revisions WHERE poster_id=?', (poster_id,)).fetchone()
            current_rev = rev[0] if rev else 0
            if poster[0] != checksum or current_versions != versions or current_rev != revision:
                raise Conflict('Bild, Kriterien oder Bewertungen wurden geändert. Bitte neu öffnen.')
            if set(values) - set(current_versions):
                raise ValueError('Nur aktive Kriterien dürfen bewertet werden.')
            changed = False
            for cid, value in values.items():
                key = (poster_id, cid, versions[cid], checksum)
                old = db.execute('SELECT value FROM ratings WHERE poster_id=? AND criterion_id=? AND version=? AND checksum=?', key).fetchone()
                if only_missing and old:
                    continue
                if value is None:
                    db.execute('DELETE FROM ratings WHERE poster_id=? AND criterion_id=? AND version=? AND checksum=?', key)
                    changed |= old is not None
                elif not old or old[0] != value:
                    db.execute('INSERT OR REPLACE INTO ratings VALUES (?,?,?,?,?,?,?)', (*key, value, source, now))
                    changed = True
            if changed:
                db.execute('DELETE FROM poster_reviews WHERE poster_id=?', (poster_id,))
            count = db.execute('''SELECT COUNT(*) FROM ratings r JOIN criteria c ON c.id=r.criterion_id AND c.version=r.version
                                  WHERE r.poster_id=? AND r.checksum=? AND c.active=1''', (poster_id, checksum)).fetchone()[0]
            if reviewed:
                if not current_versions or count != len(current_versions):
                    raise ValueError('Nur vollständig bewertete Poster können als geprüft bestätigt werden.')
                db.execute('INSERT OR REPLACE INTO poster_reviews VALUES (?,?,?)', (poster_id, self.signature(checksum, criteria), now))
                db.execute('DELETE FROM image_changes WHERE poster_id=?', (poster_id,))
            db.execute('INSERT OR REPLACE INTO rating_revisions VALUES (?,?)', (poster_id, current_rev + 1))
        return self.rating_state(poster_id)