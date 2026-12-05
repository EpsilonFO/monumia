"""Une base Supabase en mémoire, pour exercer un service de bout en bout.

Les faux clients des autres tests rendent une réponse figée par table : assez
pour un garde d'accès, pas pour une suite d'écritures qui se relisent. Celui-ci
tient de vraies lignes et applique les filtres que `services/reseau.py`
utilise (`eq`, `neq`, `in_`, `gt`, `gte`, `ilike`, `contains`, `match`, `order`,
`limit`, `range`), ainsi que `insert`, `update`, `upsert` et `delete`.

Ce qu'il ne fait PAS : vérifier les contraintes de la base (clés étrangères,
`check`, unicité hors `upsert`). Un test vert ici dit que la logique du service
se tient, pas que la migration est juste.
"""

from __future__ import annotations

import re
import uuid
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from typing import Any

# Valeurs par défaut des colonnes, telles que la migration les pose.
DEFAUTS: dict[str, dict[str, Any]] = {
    "reseau_profils": {
        "monument_id": None,
        "code_insee": None,
        "commune": "",
        "departement": "",
        "departement_num": "",
        "region": "",
        "region_code": "",
        "latitude": None,
        "longitude": None,
        "genre_lieu": "autre",
        "protection": "non_protege",
        "statut": "prive",
        "bio": "",
        "site": "",
        "cherche": [],
        "apporte": [],
        "cherche_phrase": "",
        "apporte_phrase": "",
        "epoque": "",
        "travaux": [],
        "aides": [],
        "ouverture": None,
        "prochain_chantier": "",
        "parcours_fait": False,
        "autres_lieux": [],
        "photo": None,
        "banniere": None,
        "points": 0,
        "note_somme": 0,
        "note_nombre": 0,
    },
    "reseau_canaux": {
        "cle": None,
        "nom": "",
        "description": "",
        "couleur": "#0a369d",
        "createur_id": None,
        "domaine": None,
        "territoire": "",
        "prive": False,
    },
    "reseau_canal_membres": {
        "etat": "membre",
        "role": "membre",
        "silencieux": False,
        "invite_par": None,
    },
    "reseau_messages": {"parent_id": None, "demande_aide": False, "prevenus": []},
    "reseau_relations": {"etat": "demande"},
}

# Tables dont la clé primaire est un `id` généré.
AVEC_ID = {
    "reseau_canaux",
    "reseau_messages",
    "reseau_infos",
    "reseau_recommandations",
}


class _Reponse:
    def __init__(self, data: list[dict]) -> None:
        self.data = data


def _motif_ilike(motif: str) -> re.Pattern[str]:
    sortie, i = "", 0
    while i < len(motif):
        c = motif[i]
        if c == "\\" and i + 1 < len(motif):
            sortie += re.escape(motif[i + 1])
            i += 2
            continue
        sortie += ".*" if c == "%" else "." if c == "_" else re.escape(c)
        i += 1
    return re.compile(f"^{sortie}$", re.I | re.S)


class _Requete:
    def __init__(self, base: BaseEnMemoire, table: str) -> None:
        self._base = base
        self._table = table
        self._op = "select"
        self._valeurs: Any = None
        self._conflit: list[str] = []
        self._ignorer = False
        self._filtres: list[Any] = []
        self._tris: list[tuple[str, bool]] = []
        self._limite: int | None = None
        self._plage: tuple[int, int] | None = None

    # --- opérations ---
    def select(self, *_a: Any, **_k: Any) -> _Requete:
        return self

    def insert(self, valeurs: Any, **_k: Any) -> _Requete:
        self._op, self._valeurs = "insert", valeurs
        return self

    def update(self, valeurs: dict, **_k: Any) -> _Requete:
        self._op, self._valeurs = "update", valeurs
        return self

    def upsert(
        self, valeurs: Any, *, on_conflict: str = "", ignore_duplicates: bool = False, **_k: Any
    ) -> _Requete:
        self._op, self._valeurs = "upsert", valeurs
        self._conflit = [c.strip() for c in on_conflict.split(",") if c.strip()]
        self._ignorer = ignore_duplicates
        return self

    def delete(self, **_k: Any) -> _Requete:
        self._op = "delete"
        return self

    # --- filtres ---
    def eq(self, colonne: str, valeur: Any) -> _Requete:
        self._filtres.append(lambda r: r.get(colonne) == valeur)
        return self

    def neq(self, colonne: str, valeur: Any) -> _Requete:
        self._filtres.append(lambda r: r.get(colonne) != valeur)
        return self

    def in_(self, colonne: str, valeurs: Any) -> _Requete:
        lot = list(valeurs)
        self._filtres.append(lambda r: r.get(colonne) in lot)
        return self

    def gt(self, colonne: str, valeur: Any) -> _Requete:
        self._filtres.append(lambda r: r.get(colonne) is not None and r[colonne] > valeur)
        return self

    def gte(self, colonne: str, valeur: Any) -> _Requete:
        self._filtres.append(lambda r: r.get(colonne) is not None and r[colonne] >= valeur)
        return self

    def ilike(self, colonne: str, motif: str) -> _Requete:
        regle = _motif_ilike(motif)
        self._filtres.append(lambda r: bool(regle.match(str(r.get(colonne) or ""))))
        return self

    def contains(self, colonne: str, valeurs: Any) -> _Requete:
        attendues = list(valeurs)
        self._filtres.append(lambda r: all(v in (r.get(colonne) or []) for v in attendues))
        return self

    def match(self, criteres: dict) -> _Requete:
        for colonne, valeur in criteres.items():
            self.eq(colonne, valeur)
        return self

    def order(self, colonne: str, *, desc: bool = False, **_k: Any) -> _Requete:
        self._tris.append((colonne, desc))
        return self

    def limit(self, n: int, **_k: Any) -> _Requete:
        self._limite = n
        return self

    def range(self, debut: int, fin: int, **_k: Any) -> _Requete:
        self._plage = (debut, fin)
        return self

    # --- exécution ---
    def _retenues(self) -> list[dict]:
        return [r for r in self._base.tables[self._table] if all(f(r) for f in self._filtres)]

    def execute(self) -> _Reponse:
        lignes = self._base.tables.setdefault(self._table, [])
        if self._op == "insert":
            valeurs = self._valeurs if isinstance(self._valeurs, list) else [self._valeurs]
            return _Reponse([deepcopy(self._base.inserer(self._table, v)) for v in valeurs])
        if self._op == "upsert":
            valeurs = self._valeurs if isinstance(self._valeurs, list) else [self._valeurs]
            rendus = []
            for v in valeurs:
                existante = next(
                    (
                        r
                        for r in lignes
                        if self._conflit and all(r.get(c) == v.get(c) for c in self._conflit)
                    ),
                    None,
                )
                if existante is None:
                    rendus.append(self._base.inserer(self._table, v))
                elif not self._ignorer:
                    existante.update(deepcopy(v))
                    rendus.append(existante)
            return _Reponse(deepcopy(rendus))
        if self._op == "update":
            touchees = self._retenues()
            for r in touchees:
                r.update(deepcopy(self._valeurs))
            return _Reponse(deepcopy(touchees))
        if self._op == "delete":
            retirees = self._retenues()
            self._base.tables[self._table] = [r for r in lignes if r not in retirees]
            self._base.cascade(self._table, retirees)
            return _Reponse(deepcopy(retirees))

        retenues = self._retenues()
        # Tris appliqués du dernier au premier : le tri de Python est stable.
        for colonne, desc in reversed(self._tris):
            retenues.sort(key=lambda r: (r.get(colonne) is None, r.get(colonne)), reverse=desc)
        if self._plage is not None:
            retenues = retenues[self._plage[0] : self._plage[1] + 1]
        if self._limite is not None:
            retenues = retenues[: self._limite]
        return _Reponse(deepcopy(retenues))


class _Stockage:
    """`supabase.storage.from_(bucket)` : signe tout ce qu'on lui demande, note ce qu'on efface."""

    def __init__(self) -> None:
        self.signes: list[str] = []
        self.effaces: list[str] = []

    def from_(self, _bucket: str) -> _Stockage:
        return self

    def create_signed_urls(self, chemins: list[str], _duree: int) -> list[dict]:
        self.signes += chemins
        return [{"path": c, "signedURL": f"https://stockage.test/{c}?signe"} for c in chemins]

    def remove(self, chemins: list[str]) -> None:
        self.effaces += chemins


class BaseEnMemoire:
    """`supabase.table(nom)` sur des listes de dictionnaires."""

    def __init__(self, tables: dict[str, list[dict]] | None = None) -> None:
        self.tables: dict[str, list[dict]] = {}
        self.storage = _Stockage()
        self._horloge = datetime.now(UTC)
        self._numero = 0
        for nom, lignes in (tables or {}).items():
            self.tables[nom] = [deepcopy(ligne) for ligne in lignes]

    def table(self, nom: str) -> _Requete:
        self.tables.setdefault(nom, [])
        return _Requete(self, nom)

    def _instant(self) -> str:
        """Horodatage strictement croissant, jamais en retard sur l'horloge réelle."""
        self._horloge = max(datetime.now(UTC), self._horloge + timedelta(microseconds=1))
        return self._horloge.isoformat()

    def inserer(self, table: str, valeurs: dict) -> dict:
        ligne = {**deepcopy(DEFAUTS.get(table, {})), **deepcopy(valeurs)}
        if table in AVEC_ID and not ligne.get("id"):
            ligne["id"] = str(uuid.uuid4())
        if table.startswith("reseau_"):
            ligne.setdefault("created_at", self._instant())
        if table == "reseau_canal_membres":
            ligne.setdefault("lu_le", self._instant())
        if table == "reseau_profils":
            self._numero += 1
            ligne.setdefault("numero", self._numero)
        self.tables.setdefault(table, []).append(ligne)
        return ligne

    def cascade(self, table: str, retirees: list[dict]) -> None:
        """Les `on delete cascade` dont le service dépend."""
        if table == "reseau_messages":
            ids = {r["id"] for r in retirees}
            enfants = [
                m for m in self.tables.get("reseau_messages", []) if m.get("parent_id") in ids
            ]
            ids |= {m["id"] for m in enfants}
            self.tables["reseau_messages"] = [
                m for m in self.tables.get("reseau_messages", []) if m["id"] not in ids
            ]
            for dependante in ("reseau_reactions", "reseau_avis"):
                self.tables[dependante] = [
                    r for r in self.tables.get(dependante, []) if r.get("message_id") not in ids
                ]
