"""Topic taxonomy: keyword-based baseline classifier (en + zh).

The keyword approach is intentionally simple and transparent so that anyone can
audit and improve it via PR. An LLM/embedding classifier can be plugged in later
as long as it returns the same {topic_id: weight} shape.
"""
import re

from .io import CONFIG_DIR, load_json

_ASCII_KW = re.compile(r"^[a-z0-9$#.\-_ /]+$")


class Taxonomy:
    def __init__(self, data):
        self.topics = {}
        for tid, t in data["topics"].items():
            patterns = []
            for kw in t["keywords"]:
                kw_l = kw.lower()
                if _ASCII_KW.match(kw_l):
                    # word-boundary match for latin keywords
                    patterns.append(re.compile(r"(?<![a-z0-9])" + re.escape(kw_l) + r"(?![a-z0-9])"))
                else:
                    # CJK etc.: substring match
                    patterns.append(re.compile(re.escape(kw_l)))
            self.topics[tid] = {"label": t.get("label", tid), "patterns": patterns}
            self.topics[tid]["keywords"] = [kw.lower() for kw in t["keywords"]]

    @classmethod
    def load(cls, path=None):
        return cls(load_json(path or CONFIG_DIR / "taxonomy.json"))

    def label(self, tid):
        return self.topics.get(tid, {}).get("label", tid)

    def score_text(self, text):
        """Return {topic_id: hit_count} for a single piece of text."""
        t = (text or "").lower()
        out = {}
        for tid, topic in self.topics.items():
            n = sum(len(p.findall(t)) for p in topic["patterns"])
            if n:
                out[tid] = n
        return out

    def matched_keywords(self, text):
        """Return {keyword: hit_count} across all topics."""
        t = (text or "").lower()
        out = {}
        for topic in self.topics.values():
            for kw, p in zip(topic["keywords"], topic["patterns"]):
                n = len(p.findall(t))
                if n:
                    out[kw] = out.get(kw, 0) + n
        return out

    def topics_for_query(self, query):
        """Map a free-text query to topic ids (via keywords, ids and labels)."""
        q = (query or "").lower()
        hits = set(self.score_text(q))
        for tid, topic in self.topics.items():
            if tid in q or topic["label"].lower() in q:
                hits.add(tid)
        return hits
