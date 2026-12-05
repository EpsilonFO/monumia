"""Monumia Réseau : l'entraide entre membres (migration `20261205131905`).

Tout ce que le réseau décide vit ici ; `routers/reseau.py` ne fait que valider
la forme des requêtes. Trois règles tiennent l'ensemble :

* **On n'existe dans le réseau qu'après y être entré.** Tant qu'un compte n'a
  pas de ligne `reseau_profils`, il ne voit rien et personne ne le voit
  (`exiger_membre`). Ce qu'il montre est une carte qu'il a relue : son nom
  affiché, ses lieux, leur COMMUNE (jamais une adresse). Ce que ses projets
  Monumia savent déjà (ouverture au public, aides accordées, chantier à
  venir) lui est PROPOSÉ à l'entrée, jamais publié sans lui
  (`parcours_depuis`).
* **Un canal ne se lit que de l'intérieur.** Discussion, groupe ou message
  direct : `exiger_acces_canal` est le seul passage, et il refuse en 404 pour
  ne pas révéler l'existence d'un groupe privé.
* **Les cumuls se recalculent, ils ne s'incrémentent pas.** Points et notes
  sont relus depuis leur journal après chaque écriture (`_recalculer_points`,
  `_recalculer_note`) : deux écritures concurrentes ne peuvent pas s'en perdre
  une, et rejouer une requête ne crédite pas deux fois (clé du journal).

Les requêtes restent volontairement simples (`eq`, `in_`, `order`, `range`) :
PostgREST plafonne une réponse à 1000 lignes, donc tout ce qui peut dépasser
passe par `lire_tout`. L'annuaire entier est servi d'un bloc : c'est tenable
pour un réseau de quelques centaines de membres, et c'est le premier point à
revoir s'il grandit.
"""

from __future__ import annotations

import logging
import math
import re
from collections import Counter
from collections.abc import Callable, Iterable
from datetime import UTC, datetime, timedelta
from typing import Any, cast

import httpx
from fastapi import HTTPException
from supabase import Client

from labels import TRAVAUX_LABELS, normaliser_travaux
from services import roles

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Listes fermées. Miroir : frontend/src/lib/reseau.ts (vérifié par un test).
# ---------------------------------------------------------------------------

DOMAINES = (
    "financement",
    "travaux",
    "ouverture_public",
    "evenements",
    "hebergement",
    "drac_abf",
    "juridique",
    "jardins",
    "communication",
)
# « Aucun » et « Aucune » sont des RÉPONSES, pas une absence de réponse : une
# liste vide veut dire « pas encore dit », et le profil le montre comme tel.
# Elles ne se cumulent avec rien (`_reponse_ou_rien`).
SANS_TRAVAUX = "aucun"
SANS_AIDE = "aucune"
TRAVAUX = (
    "toiture",
    "charpente",
    "maconnerie",
    "menuiseries",
    "interieurs",
    "jardins",
    "normes",
    SANS_TRAVAUX,
)
AIDES_OBTENUES = (
    "drac",
    "region",
    "departement",
    "fondation_patrimoine",
    "loto_patrimoine",
    "mecenat",
    SANS_AIDE,
)
OUVERTURES = ("oui", "saison", "ponctuel", "projet", "non")
STATUTS = ("prive", "public", "asso")
GENRES_LIEU = ("chateau", "abbaye", "manoir", "eglise", "autre")
PROTECTIONS = ("classe", "inscrit", "abords", "spr", "non_protege")
GENRES_INFO = ("aide", "contact", "alerte", "evenement", "retour")
EMOJIS = ("👍", "🙏", "❤️", "👋")
# Les rôles dans un groupe. Les discussions et les messages directs n'en ont pas.
ROLES_GROUPE = ("membre", "admin")

# Ce que rapporte chaque geste. Demander et accepter de l'aide comptent autant
# que d'en donner : c'est le parti pris du réseau, pas un oubli.
BAREME = {
    "demande": 5,
    "aide_acceptee": 5,
    "aide": 10,
    "merci": 2,
    "info": 3,
    "parcours": 5,
}

MESSAGES_PAR_CANAL = 400
INFOS_MAX = 100
RANG_FONDATEUR = 100
AUTRES_LIEUX_MAX = 20

# Photo de profil et bannière : des chemins dans le bucket privé des documents,
# sous le dossier du compte, comme les photos de monument. Le navigateur y
# dépose le fichier, le serveur ne garde que le chemin et signe à la lecture.
IMAGES = ("photo", "banniere")
BUCKET_IMAGES = "documents"
EXTENSIONS_IMAGE = (".jpg", ".jpeg", ".png", ".webp")
_DUREE_LIEN = 7 * 24 * 60 * 60
# Un lien signé est resservi tel quel pendant un jour : relire l'annuaire ne
# doit pas changer l'adresse de chaque photo, sinon le navigateur les
# retélécharge toutes.
_REPRISE_LIEN = timedelta(days=1)
_liens: dict[str, tuple[str, datetime]] = {}
SEUIL_GRAND_AIDANT = 150

COULEURS_GROUPE = ("#0a369d", "#2f8f6b", "#c24e5a", "#8a5a3c", "#5e8c4a", "#9a5bc8")
COULEURS_DISCUSSION = {
    "nat": "#0a369d",
    "reg": "#0e7c86",
    "dep": "#2f6bd8",
    "type": "#4f6d8f",
    "statut": "#9a5bc8",
}

_PAGE = 1000
_LOT = 100
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


def maintenant() -> datetime:
    return datetime.now(UTC)


def _date(valeur: str | None) -> datetime:
    """Horodatage PostgREST → datetime ; l'origine des temps si illisible."""
    if not valeur:
        return datetime.min.replace(tzinfo=UTC)
    try:
        d = datetime.fromisoformat(valeur)
    except ValueError:
        return datetime.min.replace(tzinfo=UTC)
    return d if d.tzinfo else d.replace(tzinfo=UTC)


def _lignes(requete: Any) -> list[dict]:
    """Exécute une requête et rend ses lignes : PostgREST ne les type pas."""
    return list(requete.execute().data or [])


def lire_tout(fabrique: Callable[[], Any]) -> list[dict]:
    """Toutes les lignes d'une requête, page par page.

    `fabrique` reconstruit la requête à chaque page : un builder PostgREST ne
    se rejoue pas. Elle doit porter un `order` stable, sinon deux pages peuvent
    se chevaucher.
    """
    lignes: list[dict] = []
    debut = 0
    while True:
        page = fabrique().range(debut, debut + _PAGE - 1).execute().data or []
        lignes.extend(page)
        if len(page) < _PAGE:
            return lignes
        debut += _PAGE


def par_lots(valeurs: Iterable[str], taille: int = _LOT) -> list[list[str]]:
    """Découpe une liste d'identifiants : un `in_` trop long ne passe pas dans l'URL."""
    liste = list(dict.fromkeys(valeurs))
    return [liste[i : i + taille] for i in range(0, len(liste), taille)]


def distance_km(a: dict, b: dict) -> float | None:
    """Distance à vol d'oiseau entre deux cartes, ou None si l'une n'a pas de point."""
    try:
        la1, lo1 = float(a["latitude"]), float(a["longitude"])
        la2, lo2 = float(b["latitude"]), float(b["longitude"])
    except (KeyError, TypeError, ValueError):
        return None
    r = math.pi / 180
    h = (
        math.sin((la2 - la1) * r / 2) ** 2
        + math.cos(la1 * r) * math.cos(la2 * r) * math.sin((lo2 - lo1) * r / 2) ** 2
    )
    return 2 * 6371 * math.asin(math.sqrt(h))


# ---------------------------------------------------------------------------
# Cartes de membre
# ---------------------------------------------------------------------------


def _vue_lieu(lieu: dict) -> dict:
    """Un lieu présenté en plus du principal, tel que le réseau le voit."""
    return {
        "lieu": lieu.get("lieu") or "",
        "commune": lieu.get("commune") or "",
        "departement": lieu.get("departement") or "",
        "departementNum": lieu.get("departement_num") or "",
        "region": lieu.get("region") or "",
        "regionCode": lieu.get("region_code") or "",
        "genreLieu": lieu.get("genre_lieu") or "autre",
        "protection": lieu.get("protection") or "non_protege",
    }


def carte(p: dict, liens: dict[str, str] | None = None) -> dict:
    """La carte publique d'un membre, telle que tout le réseau la voit.

    `liens` : chemin de stockage → lien signé (`_signer`). Sans lui la carte
    sort sans photo, ce qui suffit aux appels qui n'affichent rien.
    """
    nombre = int(p.get("note_nombre") or 0)
    liens = liens or {}
    return {
        "userId": p["user_id"],
        "nom": p["nom_affiche"],
        "lieu": p["lieu"],
        "commune": p.get("commune") or "",
        "departement": p.get("departement") or "",
        "departementNum": p.get("departement_num") or "",
        "region": p.get("region") or "",
        "regionCode": p.get("region_code") or "",
        "latitude": p.get("latitude"),
        "longitude": p.get("longitude"),
        "genreLieu": p.get("genre_lieu") or "autre",
        "protection": p.get("protection") or "non_protege",
        "statut": p.get("statut") or "prive",
        "bio": p.get("bio") or "",
        "site": p.get("site") or "",
        "cherche": list(p.get("cherche") or []),
        "apporte": list(p.get("apporte") or []),
        "cherchePhrase": p.get("cherche_phrase") or "",
        "apportePhrase": p.get("apporte_phrase") or "",
        "epoque": p.get("epoque") or "",
        "travaux": list(p.get("travaux") or []),
        "aides": list(p.get("aides") or []),
        "ouverture": p.get("ouverture"),
        "prochainChantier": p.get("prochain_chantier") or "",
        "parcoursFait": bool(p.get("parcours_fait")),
        "autresLieux": [_vue_lieu(lieu) for lieu in p.get("autres_lieux") or []],
        "photoUrl": liens.get(p.get("photo") or ""),
        "banniereUrl": liens.get(p.get("banniere") or ""),
        "points": int(p.get("points") or 0),
        "noteMoyenne": round(int(p.get("note_somme") or 0) / nombre, 1) if nombre else None,
        "noteNombre": nombre,
        "numero": p.get("numero"),
        "membreDepuis": p.get("created_at"),
    }


def _signer(supabase: Client, chemins: Iterable[str | None]) -> dict[str, str]:
    """Chemin de stockage → lien affichable, pour les photos et les bannières.

    Le bucket est privé : la signature passe par le service-role, si bien que
    tout membre voit la photo d'un autre. Une panne du stockage rend une carte
    sans photo plutôt qu'un annuaire en erreur.
    """
    a_present = maintenant()
    voulus = [c for c in dict.fromkeys(chemins) if c]
    rendus = {c: _liens[c][0] for c in voulus if c in _liens and _liens[c][1] > a_present}
    for lot in par_lots(c for c in voulus if c not in rendus):
        try:
            signes = supabase.storage.from_(BUCKET_IMAGES).create_signed_urls(lot, _DUREE_LIEN)
        except Exception:
            logger.warning("Signature des photos du réseau en échec", exc_info=True)
            continue
        for entree in cast(list[dict[str, Any]], signes or []):
            chemin = str(entree.get("path") or "").lstrip("/")
            lien = entree.get("signedURL") or entree.get("signedUrl")
            if chemin and lien:
                _liens[chemin] = (str(lien), a_present + _REPRISE_LIEN)
                rendus[chemin] = str(lien)
    return rendus


def cartes(supabase: Client, profils: list[dict]) -> list[dict]:
    """Les cartes de ces profils, photos signées d'un seul lot."""
    liens = _signer(supabase, (p.get(image) for p in profils for image in IMAGES))
    return [carte(p, liens) for p in profils]


def ma_carte(supabase: Client, profil: dict) -> dict:
    """Ma carte, avec ce que je suis seul à voir : de quels monuments elle vient."""
    vue = cartes(supabase, [profil])[0]
    return {
        **vue,
        "monumentId": profil.get("monument_id"),
        "codeInsee": profil.get("code_insee"),
        "autresLieux": [
            {**_vue_lieu(lieu), "monumentId": lieu.get("monument_id")}
            for lieu in profil.get("autres_lieux") or []
        ],
    }


def profil_de(supabase: Client, user_id: str) -> dict | None:
    lignes = (
        supabase.table("reseau_profils").select("*").eq("user_id", user_id).limit(1).execute().data
    )
    return lignes[0] if lignes else None


def exiger_membre(supabase: Client, user_id: str) -> dict:
    """La carte de l'appelant, ou 403 : rien du réseau ne se lit du dehors."""
    profil = profil_de(supabase, user_id)
    if profil is None:
        raise HTTPException(
            status_code=403,
            detail={"code": "hors_reseau", "message": "Entrez d'abord dans le réseau."},
        )
    return profil


def annuaire(supabase: Client) -> list[dict]:
    """Toutes les cartes, de la plus ancienne à la plus récente."""
    return lire_tout(lambda: supabase.table("reseau_profils").select("*").order("numero"))


def _profils_par_id(supabase: Client, ids: Iterable[str]) -> dict[str, dict]:
    trouves: dict[str, dict] = {}
    for lot in par_lots(i for i in ids if i):
        lignes = supabase.table("reseau_profils").select("*").in_("user_id", lot).execute().data
        trouves.update({p["user_id"]: p for p in lignes or []})
    return trouves


def _perimetres(profil: dict) -> dict[str, str]:
    """Clé de périmètre → nom du territoire, pour CHACUN des lieux du membre.

    Qui présente un château en Haute-Loire et un manoir dans le Finistère est
    des deux départements, des deux régions et des deux types de lieu.
    """
    cles = {"nat": ""}
    for lieu in (profil, *(profil.get("autres_lieux") or [])):
        if lieu.get("region_code"):
            cles.setdefault(f"reg:{lieu['region_code']}", lieu.get("region") or "")
        if lieu.get("departement_num"):
            cles.setdefault(f"dep:{lieu['departement_num']}", lieu.get("departement") or "")
        if (lieu.get("genre_lieu") or "autre") != "autre":
            cles.setdefault(f"type:{lieu['genre_lieu']}", "")
    if (profil.get("statut") or "prive") != "prive":
        cles["statut:public"] = ""
    return cles


def audiences_de(profil: dict) -> list[str]:
    """Les périmètres auxquels un membre appartient : clés de discussion et d'info."""
    return list(_perimetres(profil))


_NOMS_TYPE = {
    "chateau": "Châteaux",
    "abbaye": "Abbayes et prieurés",
    "manoir": "Manoirs et demeures",
    "eglise": "Églises et chapelles",
}


def _discussion_pour(cle: str, nom_territoire: str) -> dict:
    """Ligne `reseau_canaux` d'une discussion, à créer si elle n'existe pas.

    Le nom est écrit en français pour qui lirait la table ; le front le
    retraduit depuis la `cle`, qui est la seule chose qu'il lit vraiment.
    """
    famille, _, valeur = cle.partition(":")
    if famille == "nat":
        nom, description, territoire = (
            "Tout le réseau",
            "Le chat national. Présentez-vous et posez vos questions à tous les membres.",
            "",
        )
    elif famille == "reg":
        nom = territoire = nom_territoire or valeur
        description = "Le chat des membres de la région."
    elif famille == "dep":
        nom = territoire = nom_territoire or valeur
        description = "Les lieux du département. Rencontres, entraide, bons contacts locaux."
    elif famille == "type":
        nom, territoire = _NOMS_TYPE.get(valeur, valeur), ""
        description = "Entre lieux de même nature, partout en France."
    else:
        nom, territoire = "Patrimoine public", ""
        description = (
            "Communes, intercommunalités et associations : églises, chapelles "
            "et patrimoine communal."
        )
    return {
        "genre": "discussion",
        "cle": cle,
        "nom": nom,
        "description": description,
        "territoire": territoire,
        "couleur": COULEURS_DISCUSSION.get(famille, "#0a369d"),
    }


def _rejoindre(supabase: Client, canal_id: str, user_id: str, etat: str = "membre") -> None:
    supabase.table("reseau_canal_membres").upsert(
        {"canal_id": canal_id, "user_id": user_id, "etat": etat},
        on_conflict="canal_id,user_id",
        ignore_duplicates=True,
    ).execute()


def assurer_discussions(supabase: Client, profil: dict) -> dict[str, str]:
    """Crée au besoin les discussions du membre et l'y inscrit. Rend cle → id.

    Idempotent : rappelé à chaque enregistrement de la carte. Un membre qui
    change de département, ou qui retire un lieu, rejoint les nouvelles
    discussions sans quitter les anciennes (on ne retire jamais un accès par
    effet de bord).
    """
    perimetres = _perimetres(profil)
    for cle, nom_territoire in perimetres.items():
        supabase.table("reseau_canaux").upsert(
            _discussion_pour(cle, nom_territoire), on_conflict="cle", ignore_duplicates=True
        ).execute()
    lignes = (
        supabase.table("reseau_canaux")
        .select("id, cle")
        .in_("cle", list(perimetres))
        .execute()
        .data
    )
    ids = {c["cle"]: c["id"] for c in lignes or []}
    for canal_id in ids.values():
        _rejoindre(supabase, canal_id, profil["user_id"])
    return ids


# ---------------------------------------------------------------------------
# Points et notes
# ---------------------------------------------------------------------------


def _recalculer_points(supabase: Client, user_id: str) -> None:
    lignes = lire_tout(
        lambda: (
            supabase.table("reseau_points")
            .select("points, motif, ref")
            .eq("user_id", user_id)
            .order("motif")
            .order("ref")
        )
    )
    total = sum(int(ligne["points"]) for ligne in lignes)
    supabase.table("reseau_profils").update({"points": total}).eq("user_id", user_id).execute()


def crediter(supabase: Client, user_id: str, motif: str, ref: str) -> bool:
    """Inscrit un gain au journal. Faux si ce gain y était déjà.

    La clé (compte, motif, référence) fait l'idempotence : la deuxième réponse
    d'un même membre à une même demande ne rapporte rien de plus.
    """
    rendu = (
        supabase.table("reseau_points")
        .upsert(
            {"user_id": user_id, "motif": motif, "ref": ref, "points": BAREME[motif]},
            on_conflict="user_id,motif,ref",
            ignore_duplicates=True,
        )
        .execute()
        .data
    )
    if not rendu:
        return False
    _recalculer_points(supabase, user_id)
    return True


def _recalculer_note(supabase: Client, user_id: str) -> None:
    lignes = lire_tout(
        lambda: (
            supabase.table("reseau_avis")
            .select("note, auteur_id, message_id")
            .eq("cible_id", user_id)
            .order("auteur_id")
            .order("message_id")
        )
    )
    supabase.table("reseau_profils").update(
        {"note_somme": sum(int(a["note"]) for a in lignes), "note_nombre": len(lignes)}
    ).eq("user_id", user_id).execute()


# ---------------------------------------------------------------------------
# Entrer dans le réseau, tenir sa carte
# ---------------------------------------------------------------------------


def geocoder(code_insee: str) -> tuple[float, float] | None:
    """Centre de la commune (latitude, longitude) d'après geo.api.gouv.fr.

    Seul le code INSEE part : aucune donnée du compte. Une panne rend None, la
    carte s'enregistre sans point (le membre n'apparaît pas sur la carte de
    France) et le prochain enregistrement réessaie.
    """
    try:
        reponse = httpx.get(
            f"https://geo.api.gouv.fr/communes/{code_insee}",
            params={"fields": "centre"},
            timeout=4,
        )
        reponse.raise_for_status()
        lon, lat = reponse.json()["centre"]["coordinates"]
        return float(lat), float(lon)
    except Exception:
        logger.warning("Géocodage de la commune %s en échec", code_insee, exc_info=True)
        return None


def nom_propose(user: dict) -> str:
    """« Hélène M. » : prénom et initiale, ce que le prototype affiche partout."""
    prenom = (user.get("prenom") or "").strip()
    nom = (user.get("nom") or "").strip()
    if prenom and nom:
        return f"{prenom} {nom[0].upper()}."
    return prenom or nom or "Membre"


def genre_depuis(types: list[str] | None) -> str:
    """Le type d'édifice de la fiche, ramené aux quatre familles du réseau."""
    familles = {
        "chateau": "chateau",
        "fortification": "chateau",
        "abbaye_couvent": "abbaye",
        "manoir_demeure": "manoir",
        "hotel_particulier": "manoir",
        "maison": "manoir",
        "eglise": "eglise",
        "chapelle": "eglise",
        "temple": "eglise",
        "synagogue": "eglise",
        "autre_religieux": "eglise",
    }
    for t in types or []:
        if t in familles:
            return familles[t]
    return "autre"


def statut_depuis(proprietaires: list[str] | None) -> str:
    """Le propriétaire de la fiche, ramené aux trois statuts du réseau."""
    codes = list(proprietaires or [])
    if any(c.startswith("public_") or c == "syndicat_mixte" for c in codes):
        return "public"
    if "association" in codes:
        return "asso"
    return "prive"


# Les codes de travaux d'un projet (`labels.TRAVAUX_LABELS`), ramenés aux
# familles que le réseau affiche. Un code absent d'ici (étude préalable,
# archives, numérique) n'est pas un chantier sur le lieu : il ne dit rien.
_FAMILLE_TRAVAUX = {
    "couverture": "toiture",
    "charpente": "charpente",
    "facade": "maconnerie",
    "maconnerie": "maconnerie",
    "menuiserie": "menuiseries",
    "vitraux": "menuiseries",
    "peintures_murales": "interieurs",
    "mobilier": "interieurs",
    "orgues": "interieurs",
    "parcs_jardins": "jardins",
    "foret": "jardins",
    "electricite": "normes",
    "plomberie": "normes",
    "chauffage": "normes",
    "ventilation": "normes",
    "accessibilite": "normes",
    "mise_en_securite": "normes",
}

# Les faits du questionnaire (`data/facts.yaml`) qui disent une aide obtenue.
_FAITS_AIDE = {
    "aide_etat_obtenue": "drac",
    "subvention_regionale_travaux_obtenue": "region",
    "label_fondation_patrimoine_obtenu": "fondation_patrimoine",
}


def ouverture_depuis(reponse: Any) -> str | None:
    """La réponse au fait `ouverture_public` (choix multiple), ramenée à une ouverture."""
    choix = set(reponse) if isinstance(reponse, list) else {reponse}
    if "visite_reguliere" in choix:
        return "oui"
    if "six_mois" in choix:
        return "saison"
    if "jep_evenements" in choix:
        return "ponctuel"
    if choix & {"apres_travaux", "engagement_convention"}:
        return "projet"
    if "aucune" in choix:
        return "non"
    return None


def famille_aide(aide: dict) -> str | None:
    """Une aide du catalogue (`aides_v3`), ramenée aux familles d'aides obtenues."""
    categorie = aide.get("categorie")
    if categorie == "etat_drac":
        return "drac"
    if categorie in ("region", "departement", "mecenat"):
        return categorie
    if categorie == "fondation":
        if "loto" in (aide.get("slug") or ""):
            return "loto_patrimoine"
        if "fondation du patrimoine" in (aide.get("organisme") or "").lower():
            return "fondation_patrimoine"
        return "mecenat"
    return None


def parcours_depuis(projets: list[dict], accordees: list[dict]) -> dict:
    """Ce que les projets d'un monument disent déjà du parcours du lieu.

    `projets` du plus ancien au plus récent (la dernière réponse l'emporte),
    `accordees` les aides du catalogue dont le suivi est « accordé ». Un champ
    vide veut dire « rien ne permet de le dire » : la question reste posée à
    l'entrée dans le réseau. Rien n'est déduit d'une absence : pas de projet
    achevé ne veut pas dire aucun chantier, le questionnaire ne parle que des
    travaux ENVISAGÉS.
    """
    reponses: dict[str, Any] = {}
    faits: set[str] = set()
    a_venir: list[dict] = []
    for projet in projets:
        questionnaire = projet.get("questionnaire") or {}
        reponses.update({k: v for k, v in questionnaire.items() if not k.startswith("_")})
        etat = questionnaire.get("etat_travaux")
        if projet.get("cloture_at") or etat in ("en_cours", "acheves"):
            faits.update(
                _FAMILLE_TRAVAUX[code]
                for code in normaliser_travaux(projet.get("travaux_envisages"))
                if code in _FAMILLE_TRAVAUX
            )
        if not projet.get("cloture_at") and etat != "acheves":
            a_venir.append(projet)

    aides = {famille for aide in accordees if (famille := famille_aide(aide))}
    aides.update(famille for fait, famille in _FAITS_AIDE.items() if reponses.get(fait) == "oui")

    prochain = ""
    if a_venir:
        dernier = a_venir[-1]
        libelles = [
            TRAVAUX_LABELS[code].split(" (")[0]
            for code in normaliser_travaux(dernier.get("travaux_envisages"))
            if code in TRAVAUX_LABELS
        ]
        prochain = (dernier.get("titre") or "").strip() or ", ".join(
            libelle if i == 0 else libelle.lower() for i, libelle in enumerate(libelles)
        )
    return {
        "ouverture": ouverture_depuis(reponses.get("ouverture_public")),
        "travaux": [t for t in TRAVAUX if t in faits],
        "aides": [a for a in AIDES_OBTENUES if a in aides],
        "prochainChantier": prochain[:160],
    }


def _aides_du_catalogue(supabase: Client, aide_ids: Iterable[str]) -> dict[str, dict]:
    """Identifiant d'aide (slug ou UUID, les suivis portent l'un ou l'autre) → sa ligne."""
    trouvees: dict[str, dict] = {}
    ids = list(dict.fromkeys(i for i in aide_ids if i))
    for colonne, valeurs in (
        ("id", [i for i in ids if _UUID.match(i)]),
        ("slug", [i for i in ids if not _UUID.match(i)]),
    ):
        for lot in par_lots(valeurs):
            lignes = _lignes(
                supabase.table("aides_v3")
                .select("id, slug, categorie, organisme")
                .in_(colonne, lot)
            )
            trouvees.update({str(a[colonne]): a for a in lignes})
    return trouvees


def _parcours_par_monument(supabase: Client, monument_ids: list[str]) -> dict[str, dict]:
    """Le parcours que les projets de chaque monument laissent déjà lire.

    Un préremplissage : une lecture qui échoue rend un dictionnaire vide, et
    l'entrée dans le réseau pose alors toutes ses questions.
    """
    try:
        projets: list[dict] = []
        suivis: list[dict] = []
        for lot in par_lots(monument_ids):
            projets += _lignes(
                supabase.table("projets")
                .select(
                    "monument_id, titre, travaux_envisages, questionnaire, cloture_at, created_at"
                )
                .in_("monument_id", lot)
                .order("created_at")
            )
            suivis += _lignes(
                supabase.table("aide_suivis")
                .select("monument_id, aide_id")
                .in_("monument_id", lot)
                .eq("statut", "accorde")
            )
        aides = _aides_du_catalogue(supabase, (s["aide_id"] for s in suivis))
    except Exception:
        logger.warning("Lecture du parcours des monuments en échec", exc_info=True)
        return {}
    projets.sort(key=lambda p: p.get("created_at") or "")
    return {
        monument_id: parcours_depuis(
            [p for p in projets if p["monument_id"] == monument_id],
            [
                aides[s["aide_id"]]
                for s in suivis
                if s["monument_id"] == monument_id and s["aide_id"] in aides
            ],
        )
        for monument_id in monument_ids
    }


def _monuments_du_compte(supabase: Client, user_id: str) -> list[dict]:
    return (
        supabase.table("monuments")
        .select(
            "id, nom, code_insee, protection, proprietaire, type_edifice, "
            "siecle_construction, created_at"
        )
        .eq("user_id", user_id)
        .order("created_at")
        .execute()
        .data
        or []
    )


def lieux_proposes(supabase: Client, user_id: str) -> list[dict]:
    """Les monuments du compte, prêts à préremplir la carte et le parcours."""
    monuments = _monuments_du_compte(supabase, user_id)
    communes = _communes(supabase, [m["code_insee"] for m in monuments if m.get("code_insee")])
    parcours = _parcours_par_monument(supabase, [m["id"] for m in monuments])
    vide = parcours_depuis([], [])
    return [
        {
            "monumentId": m["id"],
            "lieu": m["nom"],
            "codeInsee": m.get("code_insee"),
            "commune": (communes.get(m.get("code_insee") or "") or {}).get("nom_commune", ""),
            "departement": (communes.get(m.get("code_insee") or "") or {}).get("departement", ""),
            "protection": m.get("protection") or "non_protege",
            "statut": statut_depuis(m.get("proprietaire")),
            "genreLieu": genre_depuis(m.get("type_edifice")),
            # Mérimée écrit « 14e s.;18e s. » : on le rend lisible, le membre corrige.
            "epoque": ", ".join(
                s.strip() for s in (m.get("siecle_construction") or "").split(";") if s.strip()
            ),
            "parcours": parcours.get(m["id"], vide),
        }
        for m in monuments
    ]


def _communes(supabase: Client, codes: Iterable[str]) -> dict[str, dict]:
    trouvees: dict[str, dict] = {}
    for lot in par_lots(codes):
        lignes = (
            supabase.table("communes")
            .select("code_insee, nom_commune, departement, departement_num, region, region_code")
            .in_("code_insee", lot)
            .execute()
            .data
        )
        trouvees.update({c["code_insee"]: c for c in lignes or []})
    return trouvees


def _reponse_ou_rien(valeurs: list[str], rien: str) -> list[str]:
    """« Aucun » ne se cumule pas : dès qu'un vrai choix est coché, il tombe."""
    return [v for v in valeurs if v != rien] or valeurs


def _sous_liste(valeurs: list[str], permises: tuple[str, ...], champ: str) -> list[str]:
    inconnues = [v for v in valeurs if v not in permises]
    if inconnues:
        raise HTTPException(status_code=422, detail=f"{champ} : valeur inconnue ({inconnues[0]})")
    return list(dict.fromkeys(valeurs))


def _site(valeur: str) -> str:
    """Un site s'affiche en lien : on n'accepte que du http(s), ou un domaine nu."""
    site = valeur.strip()
    if not site:
        return ""
    if re.match(r"^[a-z][a-z0-9+.-]*:", site, re.I) and not re.match(r"^https?://", site, re.I):
        raise HTTPException(status_code=422, detail="Adresse de site invalide")
    return site[:200]


def enregistrer_profil(supabase: Client, user_id: str, saisie: dict) -> dict:
    """Crée ou met à jour la carte de l'appelant. Rend la ligne enregistrée.

    À la première entrée seulement : les groupes de ses sujets sont rejoints
    et un mot de bienvenue part dans « Tout le réseau ». Les discussions de ses
    lieux, elles, sont rejointes à chaque enregistrement.
    """
    avant = profil_de(supabase, user_id)
    cherche = _sous_liste(saisie.get("cherche") or [], DOMAINES, "cherche")
    apporte = _sous_liste(saisie.get("apporte") or [], DOMAINES, "apporte")
    # Ce qu'on apporte peut rester vide : on entre aussi en débutant.
    if not cherche:
        raise HTTPException(
            status_code=422,
            detail="Indiquez au moins un sujet sur lequel vous cherchez de l'aide.",
        )

    ligne: dict[str, Any] = {
        "user_id": user_id,
        "nom_affiche": saisie["nom"].strip(),
        "lieu": saisie["lieu"].strip(),
        "genre_lieu": saisie.get("genre_lieu") or "autre",
        "protection": saisie.get("protection") or "non_protege",
        "statut": saisie.get("statut") or "prive",
        "bio": (saisie.get("bio") or "").strip(),
        "site": _site(saisie.get("site") or ""),
        "cherche": cherche,
        "apporte": apporte,
        "cherche_phrase": (saisie.get("cherche_phrase") or "").strip(),
        "apporte_phrase": (saisie.get("apporte_phrase") or "").strip(),
        "epoque": (saisie.get("epoque") or "").strip(),
        "travaux": _reponse_ou_rien(
            _sous_liste(saisie.get("travaux") or [], TRAVAUX, "travaux"), SANS_TRAVAUX
        ),
        "aides": _reponse_ou_rien(
            _sous_liste(saisie.get("aides") or [], AIDES_OBTENUES, "aides"), SANS_AIDE
        ),
        "ouverture": saisie.get("ouverture"),
        "prochain_chantier": (saisie.get("prochain_chantier") or "").strip(),
    }
    if not ligne["nom_affiche"] or not ligne["lieu"]:
        raise HTTPException(status_code=422, detail="Votre nom et votre lieu sont nécessaires.")

    # Le lieu principal : un monument du compte, dont on reprend la commune, ou
    # une commune choisie à la main. Un monument qui n'est pas à l'appelant est
    # ignoré plutôt que refusé : la carte reste enregistrable sans lui.
    monument_id = saisie.get("monument_id")
    code_insee = saisie.get("code_insee")
    voulus = [a for a in saisie.get("autres_lieux") or [] if a.get("monument_id")]
    miens = (
        {m["id"]: m for m in _monuments_du_compte(supabase, user_id)}
        if monument_id or voulus
        else {}
    )
    if monument_id:
        if monument_id in miens:
            code_insee = miens[monument_id].get("code_insee") or code_insee
        else:
            monument_id = None
    ligne["monument_id"] = monument_id
    ligne["code_insee"] = code_insee or None

    # Les autres lieux : d'autres monuments du compte, sous le nom que le membre
    # leur donne. Le reste (commune, type, protection) vient de leur fiche.
    autres: list[dict[str, Any]] = []
    pris = {monument_id}
    for voulu in voulus[:AUTRES_LIEUX_MAX]:
        monument = miens.get(voulu["monument_id"])
        nom = (voulu.get("lieu") or "").strip()
        if monument is None or monument["id"] in pris or not nom:
            continue
        pris.add(monument["id"])
        autres.append(
            {
                "monument_id": monument["id"],
                "lieu": nom[:120],
                "code_insee": monument.get("code_insee"),
                "genre_lieu": genre_depuis(monument.get("type_edifice")),
                "protection": monument.get("protection") or "non_protege",
            }
        )

    communes = _communes(
        supabase, [c for c in (code_insee, *(a["code_insee"] for a in autres)) if c]
    )
    for autre in autres:
        sienne = communes.get(autre["code_insee"] or "") or {}
        autre.update(
            commune=sienne.get("nom_commune", ""),
            departement=sienne.get("departement", ""),
            departement_num=sienne.get("departement_num", ""),
            region=sienne.get("region", ""),
            region_code=sienne.get("region_code") or "",
        )
    ligne["autres_lieux"] = autres

    commune = communes.get(code_insee) if code_insee else None
    if commune:
        ligne.update(
            commune=commune["nom_commune"],
            departement=commune["departement"],
            departement_num=commune["departement_num"],
            region=commune["region"],
            region_code=commune.get("region_code") or "",
        )
    else:
        ligne.update(
            code_insee=None,
            commune="",
            departement="",
            departement_num="",
            region="",
            region_code="",
        )
    meme_commune = avant is not None and avant.get("code_insee") == ligne["code_insee"]
    if meme_commune and avant and avant.get("latitude") is not None:
        ligne["latitude"], ligne["longitude"] = avant["latitude"], avant["longitude"]
    elif ligne["code_insee"]:
        point = geocoder(ligne["code_insee"])
        ligne["latitude"], ligne["longitude"] = point if point else (None, None)
    else:
        ligne["latitude"], ligne["longitude"] = None, None

    parcours = bool(saisie.get("parcours_fait")) or bool(avant and avant.get("parcours_fait"))
    ligne["parcours_fait"] = parcours

    if avant is None:
        supabase.table("reseau_profils").insert(ligne).execute()
    else:
        supabase.table("reseau_profils").update(ligne).eq("user_id", user_id).execute()

    profil = profil_de(supabase, user_id)
    assert profil is not None
    discussions = assurer_discussions(supabase, profil)

    if parcours:
        crediter(supabase, user_id, "parcours", "parcours")
    if avant is None:
        _accueillir(supabase, profil, discussions.get("nat"))
        profil = profil_de(supabase, user_id) or profil
    return profil


def _accueillir(supabase: Client, profil: dict, canal_national: str | None) -> None:
    """Première entrée : groupes des sujets cherchés, puis mot de bienvenue."""
    if profil.get("cherche"):
        groupes = (
            supabase.table("reseau_canaux")
            .select("id, domaine, prive")
            .eq("genre", "groupe")
            .in_("domaine", list(profil["cherche"]))
            .execute()
            .data
            or []
        )
        for g in groupes:
            if not g.get("prive"):
                _rejoindre(supabase, g["id"], profil["user_id"])
    if canal_national:
        cherche = profil.get("cherche_phrase") or ""
        apporte = profil.get("apporte_phrase") or ""
        suite = " ".join(
            morceau
            for morceau in (
                f"Cherche : {cherche}." if cherche else "",
                f"Peut aider : {apporte}." if apporte else "",
            )
            if morceau
        )
        lieux = [profil["lieu"], *(a["lieu"] for a in profil.get("autres_lieux") or [])]
        if len(lieux) > 2:
            presentes = f"{lieux[0]} et {len(lieux) - 1} autres lieux"
        else:
            presentes = " et ".join(lieux)
        texte = f"Bienvenue à {profil['nom_affiche']}, {presentes} !" + (
            f" {suite}" if suite else ""
        )
        supabase.table("reseau_messages").insert(
            {"canal_id": canal_national, "auteur_id": None, "texte": texte}
        ).execute()


def _chemin_image(chemin: str, user_id: str) -> str:
    """Un chemin de stockage n'est accepté que sous le dossier de l'appelant.

    Même règle que les photos de monument : sans elle, un client modifié
    ferait signer par le serveur le fichier d'un autre compte.
    """
    if "://" in chemin or chemin.startswith("/") or ".." in chemin.split("/"):
        raise HTTPException(status_code=400, detail="Image invalide")
    if not chemin.startswith(f"{user_id}/"):
        raise HTTPException(status_code=403, detail="Image non autorisée")
    if not chemin.lower().endswith(EXTENSIONS_IMAGE):
        raise HTTPException(status_code=422, detail="Format d'image non pris en charge")
    return chemin


def regler_image(supabase: Client, user_id: str, image: str, chemin: str | None) -> dict:
    """Pose, remplace ou retire (`chemin` nul) sa photo ou sa bannière. Rend sa ligne.

    L'ancien fichier est effacé au mieux : un fichier orphelin dans le bucket
    ne gêne personne, une erreur ici empêcherait de changer de photo.
    """
    profil = exiger_membre(supabase, user_id)
    if image not in IMAGES:
        raise HTTPException(status_code=422, detail="Image inconnue")
    if chemin is not None:
        chemin = _chemin_image(chemin, user_id)
    ancien = profil.get(image)
    supabase.table("reseau_profils").update({image: chemin}).eq("user_id", user_id).execute()
    if ancien and ancien != chemin:
        _liens.pop(ancien, None)
        try:
            supabase.storage.from_(BUCKET_IMAGES).remove([ancien])
        except Exception:
            logger.warning("Effacement de l'ancienne image %s en échec", ancien, exc_info=True)
    return profil_de(supabase, user_id) or profil


# ---------------------------------------------------------------------------
# Canaux
# ---------------------------------------------------------------------------


def _canal_ou_404(supabase: Client, canal_id: str) -> dict:
    lignes = supabase.table("reseau_canaux").select("*").eq("id", canal_id).limit(1).execute().data
    if not lignes:
        raise HTTPException(status_code=404, detail="Discussion introuvable")
    return lignes[0]


def _adhesion(supabase: Client, canal_id: str, user_id: str) -> dict | None:
    lignes = (
        supabase.table("reseau_canal_membres")
        .select("*")
        .eq("canal_id", canal_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
        .data
    )
    return lignes[0] if lignes else None


def exiger_acces_canal(supabase: Client, canal_id: str, user_id: str) -> tuple[dict, dict]:
    """(canal, adhésion) si l'appelant en est membre, 404 sinon.

    404 et non 403 : répondre « interdit » confirmerait qu'un groupe privé ou
    une conversation entre deux autres membres existe.
    """
    canal = _canal_ou_404(supabase, canal_id)
    adhesion = _adhesion(supabase, canal_id, user_id)
    if adhesion is None or adhesion.get("etat") != "membre":
        raise HTTPException(status_code=404, detail="Discussion introuvable")
    return canal, adhesion


def _autre_du_direct(canal: dict, user_id: str) -> str | None:
    morceaux = (canal.get("cle") or "").split(":")
    if len(morceaux) != 3 or morceaux[0] != "direct":
        return None
    return morceaux[2] if morceaux[1] == user_id else morceaux[1]


def _vue_canal(canal: dict, user_id: str) -> dict:
    return {
        "id": canal["id"],
        "genre": canal["genre"],
        "cle": canal.get("cle"),
        "nom": canal.get("nom") or "",
        "description": canal.get("description") or "",
        "couleur": canal.get("couleur") or "#0a369d",
        "createurId": canal.get("createur_id"),
        "domaine": canal.get("domaine"),
        "territoire": canal.get("territoire") or "",
        "prive": bool(canal.get("prive")),
        "autreId": _autre_du_direct(canal, user_id) if canal["genre"] == "direct" else None,
    }


def _membres_par_canal(supabase: Client, canal_ids: list[str]) -> dict[str, list[dict]]:
    """Adhésions (tous états) des canaux donnés, groupées par canal."""
    groupes: dict[str, list[dict]] = {c: [] for c in canal_ids}
    for lot in par_lots(canal_ids):
        lignes = lire_tout(
            lambda lot=lot: (
                supabase.table("reseau_canal_membres")
                .select("*")
                .in_("canal_id", lot)
                .order("canal_id")
                .order("user_id")
            )
        )
        for ligne in lignes:
            groupes.setdefault(ligne["canal_id"], []).append(ligne)
    return groupes


def _non_lus_par_canal(
    supabase: Client, user_id: str, lu: dict[str, datetime]
) -> tuple[Counter[str], dict[str, str]]:
    """(non-lus, date du dernier message) par canal, pour ces canaux et leur « lu jusqu'à »."""
    non_lus: Counter[str] = Counter()
    dernier: dict[str, str] = {}
    if not lu:
        return non_lus, dernier
    seuil = min(lu.values()).isoformat()
    for lot in par_lots(lu):
        recents = (
            supabase.table("reseau_messages")
            .select("canal_id, auteur_id, created_at")
            .in_("canal_id", lot)
            .gt("created_at", seuil)
            .order("created_at", desc=True)
            .limit(_PAGE)
            .execute()
            .data
            or []
        )
        for m in recents:
            canal_id = m["canal_id"]
            if canal_id not in dernier:
                dernier[canal_id] = m["created_at"]
            if m.get("auteur_id") != user_id and _date(m["created_at"]) > lu[canal_id]:
                non_lus[canal_id] += 1
    return non_lus, dernier


def non_lus(supabase: Client, user_id: str) -> int:
    """Mes messages non lus, tous canaux confondus : la pastille de l'onglet « Réseau ».

    Les canaux en silencieux n'y comptent pas, comme dans la barre latérale.
    Zéro, et non 403, pour un compte qui n'est pas entré dans le réseau :
    l'onglet est affiché à tout le monde et relit ce compteur en continu.
    """
    adhesions = (
        supabase.table("reseau_canal_membres")
        .select("*")
        .eq("user_id", user_id)
        .eq("etat", "membre")
        .execute()
        .data
        or []
    )
    lu = {a["canal_id"]: _date(a.get("lu_le")) for a in adhesions if not a.get("silencieux")}
    return sum(_non_lus_par_canal(supabase, user_id, lu)[0].values())


def resume(supabase: Client, user_id: str) -> dict:
    """Ce que la barre latérale affiche : mes canaux, leurs non-lus, mes alertes."""
    profil = exiger_membre(supabase, user_id)
    adhesions = (
        supabase.table("reseau_canal_membres")
        .select("*")
        .eq("user_id", user_id)
        .eq("etat", "membre")
        .execute()
        .data
        or []
    )
    lu = {a["canal_id"]: _date(a.get("lu_le")) for a in adhesions}
    miennes = {a["canal_id"]: a for a in adhesions}
    canaux: list[dict] = []
    for lot in par_lots(lu):
        canaux += _lignes(supabase.table("reseau_canaux").select("*").in_("id", lot))

    collectifs = [c["id"] for c in canaux if c["genre"] != "direct"]
    membres = _membres_par_canal(supabase, collectifs)

    non_lus, dernier = _non_lus_par_canal(supabase, user_id, lu)

    vues = []
    for c in canaux:
        vue = _vue_canal(c, user_id)
        vue["nonLus"] = non_lus.get(c["id"], 0)
        vue["dernierMessageLe"] = dernier.get(c["id"])
        vue["silencieux"] = bool(miennes[c["id"]].get("silencieux"))
        vue["monRole"] = _role(miennes[c["id"]]) if c["genre"] == "groupe" else None
        vue["nbMembres"] = (
            2
            if c["genre"] == "direct"
            else sum(1 for m in membres.get(c["id"], []) if m["etat"] == "membre")
        )
        vues.append(vue)
    vues.sort(key=lambda v: (v["nom"].lower(), v["id"]))

    mes_groupes = [
        c["id"] for c in canaux if c["genre"] == "groupe" and _role(miennes[c["id"]]) == "admin"
    ]
    adhesions_en_attente = sum(
        1 for g in mes_groupes for m in membres.get(g, []) if m["etat"] == "demande"
    )
    invitations = (
        supabase.table("reseau_canal_membres")
        .select("canal_id")
        .eq("user_id", user_id)
        .eq("etat", "invite")
        .execute()
        .data
        or []
    )
    relations_recues = (
        supabase.table("reseau_relations")
        .select("demandeur_id")
        .eq("cible_id", user_id)
        .eq("etat", "demande")
        .execute()
        .data
        or []
    )
    infos = _infos_visibles(supabase, profil)
    autres = [i for i in infos if i["auteur_id"] != user_id]
    recus = _recus_par_info(supabase, [i["id"] for i in autres])
    return {
        "canaux": vues,
        "demandesRelation": len(relations_recues),
        "demandesAdhesion": adhesions_en_attente,
        "invitationsGroupe": len(invitations),
        "infosARecevoir": sum(1 for i in autres if user_id not in recus.get(i["id"], [])),
        "derniereInfoLe": max((i["created_at"] for i in autres), default=None),
    }


def groupes(supabase: Client, user_id: str) -> list[dict]:
    """Tous les groupes du réseau, pour « Trouver un groupe »."""
    exiger_membre(supabase, user_id)
    canaux = lire_tout(
        lambda: (
            supabase.table("reseau_canaux")
            .select("*")
            .eq("genre", "groupe")
            .order("created_at")
            .order("id")
        )
    )
    membres = _membres_par_canal(supabase, [c["id"] for c in canaux])
    rendu = []
    for c in canaux:
        vue = _vue_canal(c, user_id)
        lignes = membres.get(c["id"], [])
        vue["nbMembres"] = sum(1 for m in lignes if m["etat"] == "membre")
        vue["monEtat"] = next((m["etat"] for m in lignes if m["user_id"] == user_id), None)
        rendu.append(vue)
    return rendu


def _role(adhesion: dict | None) -> str:
    """Le rôle que porte une adhésion : seul un membre entré peut être administrateur."""
    if adhesion and adhesion.get("etat") == "membre" and adhesion.get("role") == "admin":
        return "admin"
    return "membre"


def _membres_du(supabase: Client, canal_id: str) -> list[dict]:
    return _membres_par_canal(supabase, [canal_id]).get(canal_id, [])


def _entrer(supabase: Client, canal_id: str, user_id: str, *, role: str = "membre") -> None:
    """Fait entrer `user_id` dans le canal, qu'il y ait déjà une demande, une invitation ou rien."""
    supabase.table("reseau_canal_membres").upsert(
        {
            "canal_id": canal_id,
            "user_id": user_id,
            "etat": "membre",
            "role": role,
            "invite_par": None,
            "lu_le": maintenant().isoformat(),
        },
        on_conflict="canal_id,user_id",
    ).execute()


def _regler_role(supabase: Client, canal_id: str, user_id: str, role: str) -> None:
    supabase.table("reseau_canal_membres").update({"role": role}).eq("canal_id", canal_id).eq(
        "user_id", user_id
    ).execute()


def _assurer_un_admin(supabase: Client, canal_id: str) -> None:
    """Un groupe qui a des membres a toujours un administrateur.

    À défaut (le dernier vient de partir), le plus ancien membre le devient.
    Vidé de ses membres, le groupe revient à la plus ancienne demande d'entrée
    en attente : plus personne ne pourrait la trancher.
    """
    lignes = _membres_du(supabase, canal_id)
    membres = [a for a in lignes if a["etat"] == "membre"]
    if any(_role(a) == "admin" for a in membres):
        return

    def anciennete(a: dict) -> tuple[str, str]:
        return (a.get("created_at") or "", a["user_id"])

    if membres:
        _regler_role(supabase, canal_id, min(membres, key=anciennete)["user_id"], "admin")
        return
    demandes = [a for a in lignes if a["etat"] == "demande"]
    if demandes:
        _entrer(supabase, canal_id, min(demandes, key=anciennete)["user_id"], role="admin")


def _exiger_admin_du_groupe(supabase: Client, canal_id: str, user_id: str) -> dict:
    """Le groupe, si l'appelant en est administrateur.

    404 pour qui n'en est pas membre (le groupe peut être privé), 403 pour un
    membre sans le rôle.
    """
    canal, adhesion = exiger_acces_canal(supabase, canal_id, user_id)
    if canal["genre"] != "groupe":
        raise HTTPException(status_code=404, detail="Groupe introuvable")
    if _role(adhesion) != "admin":
        raise HTTPException(status_code=403, detail="Réservé aux administrateurs du groupe.")
    return canal


def creer_groupe(supabase: Client, user_id: str, nom: str, description: str, prive: bool) -> dict:
    profil = exiger_membre(supabase, user_id)
    nom, description = nom.strip(), description.strip()
    if not nom or not description:
        raise HTTPException(status_code=422, detail="Un nom et une phrase de présentation.")
    couleur = COULEURS_GROUPE[sum(ord(c) for c in nom) % len(COULEURS_GROUPE)]
    canal = (
        supabase.table("reseau_canaux")
        .insert(
            {
                "genre": "groupe",
                "nom": nom,
                "description": description,
                "couleur": couleur,
                "createur_id": user_id,
                "territoire": profil.get("departement") or "",
                "prive": prive,
            }
        )
        .execute()
        .data[0]
    )
    _entrer(supabase, canal["id"], user_id, role="admin")
    supabase.table("reseau_messages").insert(
        {
            "canal_id": canal["id"],
            "auteur_id": None,
            "texte": (
                f"Groupe créé par {profil['nom_affiche']} : invitez les membres "
                "concernés et posez la première question."
            ),
        }
    ).execute()
    return _vue_canal(canal, user_id)


def rejoindre_groupe(supabase: Client, user_id: str, canal_id: str) -> str:
    """Entre dans un groupe public, accepte une invitation, ou demande l'entrée
    d'un groupe privé. Rend l'état obtenu.

    Un groupe sans administrateur (tout le monde est parti) ne peut plus
    trancher de demande : celui qui y entre le reprend.
    """
    exiger_membre(supabase, user_id)
    canal = _canal_ou_404(supabase, canal_id)
    if canal["genre"] != "groupe":
        raise HTTPException(status_code=404, detail="Groupe introuvable")
    lignes = _membres_du(supabase, canal_id)
    mienne = next((a for a in lignes if a["user_id"] == user_id), None)
    if mienne and mienne["etat"] == "membre":
        return "membre"
    tenu = any(_role(a) == "admin" for a in lignes)
    invite = mienne is not None and mienne["etat"] == "invite"
    if invite or not canal.get("prive") or not tenu:
        _entrer(supabase, canal_id, user_id, role="membre" if tenu else "admin")
        return "membre"
    if mienne is None:
        _rejoindre(supabase, canal_id, user_id, "demande")
    return "demande"


def quitter_canal(supabase: Client, user_id: str, canal_id: str) -> None:
    """Quitte un groupe, retire sa demande ou décline une invitation.

    Les discussions ne se quittent pas (elles se mettent en silencieux). Le
    dernier administrateur qui part laisse le rôle au plus ancien membre.
    """
    canal = _canal_ou_404(supabase, canal_id)
    if canal["genre"] != "groupe":
        raise HTTPException(status_code=409, detail="Seuls les groupes se quittent.")
    supabase.table("reseau_canal_membres").delete().eq("canal_id", canal_id).eq(
        "user_id", user_id
    ).execute()
    _assurer_un_admin(supabase, canal_id)


def trancher_adhesion(
    supabase: Client, user_id: str, canal_id: str, candidat_id: str, accepter: bool
) -> None:
    """Un administrateur du groupe accepte ou écarte une demande d'entrée."""
    _exiger_admin_du_groupe(supabase, canal_id, user_id)
    adhesion = _adhesion(supabase, canal_id, candidat_id)
    if adhesion is None or adhesion["etat"] != "demande":
        return
    if accepter:
        _entrer(supabase, canal_id, candidat_id)
    else:
        supabase.table("reseau_canal_membres").delete().eq("canal_id", canal_id).eq(
            "user_id", candidat_id
        ).execute()


def inviter_au_groupe(supabase: Client, user_id: str, canal_id: str, cible_id: str) -> str:
    """Propose à un membre du réseau d'entrer dans le groupe. Rend son état.

    Dans un groupe privé, seuls les administrateurs invitent. L'invité entre
    quand il accepte (`rejoindre_groupe`) ; s'il avait déjà demandé l'entrée,
    l'invitation d'un administrateur vaut accord.
    """
    exiger_membre(supabase, user_id)
    canal, adhesion = exiger_acces_canal(supabase, canal_id, user_id)
    if canal["genre"] != "groupe":
        raise HTTPException(status_code=404, detail="Groupe introuvable")
    admin = _role(adhesion) == "admin"
    if canal.get("prive") and not admin:
        raise HTTPException(
            status_code=403,
            detail="Dans un groupe privé, seuls les administrateurs invitent.",
        )
    if profil_de(supabase, cible_id) is None:
        raise HTTPException(status_code=404, detail="Membre introuvable")
    existante = _adhesion(supabase, canal_id, cible_id)
    if existante is None:
        supabase.table("reseau_canal_membres").upsert(
            {"canal_id": canal_id, "user_id": cible_id, "etat": "invite", "invite_par": user_id},
            on_conflict="canal_id,user_id",
            ignore_duplicates=True,
        ).execute()
        return "invite"
    if existante["etat"] == "demande" and admin:
        _entrer(supabase, canal_id, cible_id)
        return "membre"
    return existante["etat"]


def retirer_du_groupe(supabase: Client, user_id: str, canal_id: str, cible_id: str) -> None:
    """Un administrateur retire un membre du groupe, ou annule une invitation."""
    _exiger_admin_du_groupe(supabase, canal_id, user_id)
    if cible_id == user_id:
        raise HTTPException(status_code=409, detail="Pour partir, quittez le groupe.")
    supabase.table("reseau_canal_membres").delete().eq("canal_id", canal_id).eq(
        "user_id", cible_id
    ).execute()


def regler_role_groupe(
    supabase: Client, user_id: str, canal_id: str, cible_id: str, role: str
) -> None:
    """Un administrateur nomme un autre administrateur, ou lui retire le rôle."""
    _exiger_admin_du_groupe(supabase, canal_id, user_id)
    if role not in ROLES_GROUPE:
        raise HTTPException(status_code=422, detail="Rôle inconnu")
    lignes = [a for a in _membres_du(supabase, canal_id) if a["etat"] == "membre"]
    cible = next((a for a in lignes if a["user_id"] == cible_id), None)
    if cible is None:
        raise HTTPException(status_code=404, detail="Membre introuvable")
    autres_admins = [a for a in lignes if _role(a) == "admin" and a["user_id"] != cible_id]
    if role == "membre" and not autres_admins:
        raise HTTPException(
            status_code=409,
            detail="Un groupe garde au moins un administrateur : nommez-en un autre d'abord.",
        )
    _regler_role(supabase, canal_id, cible_id, role)


def regler_silencieux(supabase: Client, user_id: str, canal_id: str, actif: bool) -> None:
    """Met un de ses canaux en silencieux, ou l'en sort."""
    exiger_acces_canal(supabase, canal_id, user_id)
    supabase.table("reseau_canal_membres").update({"silencieux": actif}).eq(
        "canal_id", canal_id
    ).eq("user_id", user_id).execute()


def ouvrir_direct(supabase: Client, user_id: str, autre_id: str, *, accepte: bool = False) -> str:
    """La conversation entre deux membres, créée au besoin. Rend son identifiant.

    `accepte` : l'appelant répond à une proposition d'aide (« Pour vous »). Le
    gain n'est inscrit que si l'autre apporte réellement un sujet qu'il cherche,
    et une seule fois par personne.
    """
    profil = exiger_membre(supabase, user_id)
    if autre_id == user_id:
        raise HTTPException(status_code=409, detail="On ne s'écrit pas à soi-même.")
    autre = profil_de(supabase, autre_id)
    if autre is None:
        raise HTTPException(status_code=404, detail="Membre introuvable")
    a, b = sorted((user_id, autre_id))
    cle = f"direct:{a}:{b}"
    supabase.table("reseau_canaux").upsert(
        {"genre": "direct", "cle": cle}, on_conflict="cle", ignore_duplicates=True
    ).execute()
    canal = supabase.table("reseau_canaux").select("id").eq("cle", cle).limit(1).execute().data[0]
    _rejoindre(supabase, canal["id"], user_id)
    _rejoindre(supabase, canal["id"], autre_id)
    if accepte and set(autre.get("apporte") or []) & set(profil.get("cherche") or []):
        crediter(supabase, user_id, "aide_acceptee", autre_id)
    return canal["id"]


# ---------------------------------------------------------------------------
# Messages
# ---------------------------------------------------------------------------


def _vue_message(m: dict, reactions: dict[str, dict[str, list[str]]]) -> dict:
    return {
        "id": m["id"],
        "canalId": m["canal_id"],
        "auteurId": m.get("auteur_id"),
        "parentId": m.get("parent_id"),
        "texte": m["texte"],
        "demandeAide": bool(m.get("demande_aide")),
        "prevenus": list(m.get("prevenus") or []),
        "creeLe": m["created_at"],
        "reactions": reactions.get(m["id"], {}),
    }


def lire_canal(supabase: Client, user_id: str, canal_id: str) -> dict:
    """Le canal, ses derniers messages avec leurs fils, et qui s'y trouve.

    Lire marque lu : `lu_le` passe au dernier message servi (ou à maintenant
    s'il est plus tard), pas à l'horloge seule, pour qu'un écart d'horloge entre
    ce serveur et la base ne laisse pas un message éternellement « non lu ».
    """
    exiger_membre(supabase, user_id)
    canal, adhesion = exiger_acces_canal(supabase, canal_id, user_id)
    lignes = (
        supabase.table("reseau_messages")
        .select("*")
        .eq("canal_id", canal_id)
        .order("created_at", desc=True)
        .limit(MESSAGES_PAR_CANAL)
        .execute()
        .data
        or []
    )
    lignes.reverse()

    reactions: dict[str, dict[str, list[str]]] = {}
    if lignes:
        brutes = lire_tout(
            lambda: (
                supabase.table("reseau_reactions")
                .select("message_id, user_id, emoji, created_at")
                .eq("canal_id", canal_id)
                .gte("created_at", lignes[0]["created_at"])
                .order("created_at")
                .order("user_id")
            )
        )
        for r in brutes:
            reactions.setdefault(r["message_id"], {}).setdefault(r["emoji"], []).append(
                r["user_id"]
            )

    # Une réponse est toujours plus récente que son parent : si le parent est
    # dans la fenêtre, tout son fil y est aussi. Une réponse dont le parent est
    # sorti de la fenêtre est simplement omise.
    premiers = [m for m in lignes if not m.get("parent_id")]
    connus = {m["id"] for m in premiers}
    fils: dict[str, list[dict]] = {}
    for m in lignes:
        parent = m.get("parent_id")
        if parent and parent in connus:
            fils.setdefault(parent, []).append(_vue_message(m, reactions))

    mes_notes = lire_tout(
        lambda: (
            supabase.table("reseau_avis")
            .select("message_id, note")
            .eq("auteur_id", user_id)
            .order("message_id")
        )
    )
    messages = []
    for m in premiers:
        vue = _vue_message(m, reactions)
        vue["reponses"] = fils.get(m["id"], [])
        messages.append(vue)

    adhesions = _membres_par_canal(supabase, [canal_id]).get(canal_id, [])
    auteurs = Counter(m["auteur_id"] for m in lignes if m.get("auteur_id"))

    lu_le = maintenant()
    if lignes:
        lu_le = max(lu_le, _date(lignes[-1]["created_at"]))
    supabase.table("reseau_canal_membres").update({"lu_le": lu_le.isoformat()}).eq(
        "canal_id", canal_id
    ).eq("user_id", user_id).execute()

    vue_canal = _vue_canal(canal, user_id)
    vue_canal["nbMembres"] = sum(1 for a in adhesions if a["etat"] == "membre")
    vue_canal["silencieux"] = bool(adhesion.get("silencieux"))
    groupe = canal["genre"] == "groupe"
    admin = groupe and _role(adhesion) == "admin"
    vue_canal["monRole"] = _role(adhesion) if groupe else None
    return {
        "canal": vue_canal,
        "messages": messages,
        "membres": [a["user_id"] for a in adhesions if a["etat"] == "membre"][:200],
        "admins": [a["user_id"] for a in adhesions if _role(a) == "admin"] if groupe else [],
        # Les invitations sans réponse : qui peut inviter voit qui l'est déjà.
        "invites": [a["user_id"] for a in adhesions if a["etat"] == "invite"] if groupe else [],
        "demandes": [a["user_id"] for a in adhesions if a["etat"] == "demande"] if admin else [],
        "plusActifs": [auteur for auteur, _ in auteurs.most_common(3)],
        "mesNotes": {n["message_id"]: n["note"] for n in mes_notes},
    }


def _a_prevenir(supabase: Client, canal: dict, demandeur: dict) -> list[str]:
    """Jusqu'à deux membres du canal qui connaissent le sujet, les plus proches d'abord.

    Le sujet est celui du groupe s'il en a un, sinon ce que le demandeur
    cherche. Personne ne correspond : personne n'est prévenu, plutôt qu'un
    membre pris au hasard.
    """
    sujets = {canal["domaine"]} if canal.get("domaine") else set(demandeur.get("cherche") or [])
    if not sujets:
        return []
    adhesions = _membres_par_canal(supabase, [canal["id"]]).get(canal["id"], [])
    # Qui a mis le canal en silencieux ne veut pas y être sollicité.
    ids = [a["user_id"] for a in adhesions if a["etat"] == "membre" and not a.get("silencieux")]
    profils = _profils_par_id(supabase, (i for i in ids if i != demandeur["user_id"]))
    candidats = [p for p in profils.values() if sujets & set(p.get("apporte") or [])]

    def cle(p: dict) -> tuple[float, int]:
        d = distance_km(demandeur, p)
        return (d if d is not None else math.inf, -int(p.get("points") or 0))

    return [p["user_id"] for p in sorted(candidats, key=cle)[:2]]


def poster(
    supabase: Client,
    user_id: str,
    canal_id: str,
    texte: str,
    *,
    demande_aide: bool = False,
    parent_id: str | None = None,
) -> dict:
    """Écrit un message, ou une réponse dans un fil. Rend le message et les gains."""
    profil = exiger_membre(supabase, user_id)
    canal, _ = exiger_acces_canal(supabase, canal_id, user_id)
    texte = texte.strip()
    if not texte:
        raise HTTPException(status_code=422, detail="Message vide")

    parent = None
    if parent_id:
        parents = (
            supabase.table("reseau_messages")
            .select("*")
            .eq("id", parent_id)
            .limit(1)
            .execute()
            .data
        )
        parent = parents[0] if parents else None
        if parent is None or parent["canal_id"] != canal_id or parent.get("parent_id"):
            raise HTTPException(status_code=404, detail="Message introuvable")
    # Une demande d'aide ouvre un fil dans un lieu collectif : ni réponse, ni
    # message direct ne peuvent en être une.
    demande_aide = demande_aide and parent is None and canal["genre"] != "direct"

    ligne = {
        "canal_id": canal_id,
        "auteur_id": user_id,
        "parent_id": parent_id,
        "texte": texte,
        "demande_aide": demande_aide,
        "prevenus": _a_prevenir(supabase, canal, profil) if demande_aide else [],
    }
    message = supabase.table("reseau_messages").insert(ligne).execute().data[0]

    gains: list[str] = []
    if demande_aide and crediter(supabase, user_id, "demande", message["id"]):
        gains.append("demande")
    if (
        parent
        and parent.get("demande_aide")
        and parent.get("auteur_id") != user_id
        and crediter(supabase, user_id, "aide", parent["id"])
    ):
        gains.append("aide")

    supabase.table("reseau_canal_membres").update(
        {"lu_le": max(maintenant(), _date(message["created_at"])).isoformat()}
    ).eq("canal_id", canal_id).eq("user_id", user_id).execute()
    return {"message": {**_vue_message(message, {}), "reponses": []}, "gains": gains}


def _message_accessible(supabase: Client, user_id: str, message_id: str) -> dict:
    lignes = (
        supabase.table("reseau_messages").select("*").eq("id", message_id).limit(1).execute().data
    )
    if not lignes:
        raise HTTPException(status_code=404, detail="Message introuvable")
    exiger_acces_canal(supabase, lignes[0]["canal_id"], user_id)
    return lignes[0]


def reagir(supabase: Client, user_id: str, message_id: str, emoji: str) -> bool:
    """Pose ou retire une réaction. Rend vrai si elle est posée après l'appel."""
    exiger_membre(supabase, user_id)
    if emoji not in EMOJIS:
        raise HTTPException(status_code=422, detail="Réaction inconnue")
    message = _message_accessible(supabase, user_id, message_id)
    cle = {"message_id": message_id, "user_id": user_id, "emoji": emoji}
    existante = supabase.table("reseau_reactions").select("message_id").match(cle).execute().data
    if existante:
        supabase.table("reseau_reactions").delete().match(cle).execute()
        return False
    supabase.table("reseau_reactions").upsert(
        {**cle, "canal_id": message["canal_id"]},
        on_conflict="message_id,user_id,emoji",
        ignore_duplicates=True,
    ).execute()
    return True


def supprimer_message(supabase: Client, user_id: str, message_id: str) -> None:
    """Son auteur retire un message. Un administrateur de Monumia peut retirer
    n'importe lequel, un administrateur de groupe ceux de son groupe."""
    lignes = (
        supabase.table("reseau_messages").select("*").eq("id", message_id).limit(1).execute().data
    )
    if not lignes:
        return
    message = lignes[0]
    permis = (
        message.get("auteur_id") == user_id
        or roles.est_admin(supabase, user_id)
        or _role(_adhesion(supabase, message["canal_id"], user_id)) == "admin"
    )
    if not permis:
        raise HTTPException(status_code=403, detail="Ce message n'est pas le vôtre.")
    supabase.table("reseau_messages").delete().eq("id", message_id).execute()


def remercier(supabase: Client, user_id: str, reponse_id: str, note: int) -> None:
    """« Dites merci » : l'auteur d'une demande d'aide note une réponse de son fil."""
    exiger_membre(supabase, user_id)
    reponse = _message_accessible(supabase, user_id, reponse_id)
    parent = None
    if reponse.get("parent_id"):
        parents = (
            supabase.table("reseau_messages")
            .select("*")
            .eq("id", reponse["parent_id"])
            .limit(1)
            .execute()
            .data
        )
        parent = parents[0] if parents else None
    cible = reponse.get("auteur_id")
    if (
        parent is None
        or not parent.get("demande_aide")
        or parent.get("auteur_id") != user_id
        or not cible
        or cible == user_id
    ):
        raise HTTPException(
            status_code=409, detail="On ne remercie que les réponses à sa propre demande d'aide."
        )
    supabase.table("reseau_avis").upsert(
        {"auteur_id": user_id, "message_id": reponse_id, "cible_id": cible, "note": note},
        on_conflict="auteur_id,message_id",
    ).execute()
    _recalculer_note(supabase, cible)
    crediter(supabase, user_id, "merci", reponse_id)


def _echapper_ilike(q: str) -> str:
    return q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def rechercher(supabase: Client, user_id: str, q: str) -> list[dict]:
    """Messages de MES canaux qui contiennent la saisie, les plus récents d'abord."""
    exiger_membre(supabase, user_id)
    q = q.strip()
    if len(q) < 2:
        return []
    adhesions = (
        supabase.table("reseau_canal_membres")
        .select("canal_id")
        .eq("user_id", user_id)
        .eq("etat", "membre")
        .execute()
        .data
        or []
    )
    trouves: list[dict] = []
    for lot in par_lots(a["canal_id"] for a in adhesions):
        trouves += _lignes(
            supabase.table("reseau_messages")
            .select("*")
            .in_("canal_id", lot)
            .ilike("texte", f"%{_echapper_ilike(q)}%")
            .order("created_at", desc=True)
            .limit(30)
        )
    trouves.sort(key=lambda m: m["created_at"], reverse=True)
    return [_vue_message(m, {}) for m in trouves[:30]]


# ---------------------------------------------------------------------------
# Infos du réseau
# ---------------------------------------------------------------------------


def _infos_visibles(supabase: Client, profil: dict) -> list[dict]:
    """Les infos adressées à l'un de mes périmètres, plus les miennes."""
    lignes = (
        supabase.table("reseau_infos")
        .select("*")
        .order("created_at", desc=True)
        .limit(_PAGE)
        .execute()
        .data
        or []
    )
    miennes = set(audiences_de(profil))
    return [i for i in lignes if i["audience"] in miennes or i["auteur_id"] == profil["user_id"]][
        :INFOS_MAX
    ]


def _recus_par_info(supabase: Client, info_ids: list[str]) -> dict[str, list[str]]:
    recus: dict[str, list[str]] = {}
    for lot in par_lots(info_ids):
        lignes = lire_tout(
            lambda lot=lot: (
                supabase.table("reseau_infos_recus")
                .select("info_id, user_id")
                .in_("info_id", lot)
                .order("info_id")
                .order("user_id")
            )
        )
        for ligne in lignes:
            recus.setdefault(ligne["info_id"], []).append(ligne["user_id"])
    return recus


def infos(supabase: Client, user_id: str) -> list[dict]:
    profil = exiger_membre(supabase, user_id)
    lignes = _infos_visibles(supabase, profil)
    recus = _recus_par_info(supabase, [i["id"] for i in lignes])
    return [
        {
            "id": i["id"],
            "auteurId": i["auteur_id"],
            "genre": i["genre"],
            "audience": i["audience"],
            "texte": i["texte"],
            "creeLe": i["created_at"],
            "recus": recus.get(i["id"], []),
        }
        for i in lignes
    ]


def partager_info(supabase: Client, user_id: str, genre: str, audience: str, texte: str) -> str:
    """Publie une info vers un périmètre AUQUEL l'auteur appartient. Rend son id."""
    profil = exiger_membre(supabase, user_id)
    if audience not in audiences_de(profil):
        raise HTTPException(status_code=422, detail="Vous n'appartenez pas à ce périmètre.")
    texte = texte.strip()
    if not texte:
        raise HTTPException(status_code=422, detail="Écrivez votre info.")
    info = (
        supabase.table("reseau_infos")
        .insert({"auteur_id": user_id, "genre": genre, "audience": audience, "texte": texte})
        .execute()
        .data[0]
    )
    crediter(supabase, user_id, "info", info["id"])
    return info["id"]


def basculer_recu(supabase: Client, user_id: str, info_id: str) -> bool:
    """« Bien reçu », ou son retrait. Rend vrai si l'info est marquée après l'appel."""
    profil = exiger_membre(supabase, user_id)
    if not any(i["id"] == info_id for i in _infos_visibles(supabase, profil)):
        raise HTTPException(status_code=404, detail="Info introuvable")
    cle = {"info_id": info_id, "user_id": user_id}
    if supabase.table("reseau_infos_recus").select("info_id").match(cle).execute().data:
        supabase.table("reseau_infos_recus").delete().match(cle).execute()
        return False
    supabase.table("reseau_infos_recus").upsert(
        cle, on_conflict="info_id,user_id", ignore_duplicates=True
    ).execute()
    return True


# ---------------------------------------------------------------------------
# Relations et recommandations
# ---------------------------------------------------------------------------


def _relations_de(supabase: Client, user_id: str) -> list[dict]:
    """Toutes les lignes de relation où le membre figure, d'un côté ou de l'autre."""
    envoyees = (
        supabase.table("reseau_relations").select("*").eq("demandeur_id", user_id).execute().data
    )
    recues = supabase.table("reseau_relations").select("*").eq("cible_id", user_id).execute().data
    return (envoyees or []) + (recues or [])


def _relies(lignes: list[dict], user_id: str) -> list[str]:
    return [
        r["cible_id"] if r["demandeur_id"] == user_id else r["demandeur_id"]
        for r in lignes
        if r["etat"] == "acceptee"
    ]


def etat_relation(lignes: list[dict], moi: str, autre: str) -> str:
    """`aucune`, `demande_envoyee`, `demande_recue` ou `acceptee`, vu de `moi`."""
    for r in lignes:
        if {r["demandeur_id"], r["cible_id"]} != {moi, autre}:
            continue
        if r["etat"] == "acceptee":
            return "acceptee"
        return "demande_envoyee" if r["demandeur_id"] == moi else "demande_recue"
    return "aucune"


def demander_relation(supabase: Client, user_id: str, cible_id: str) -> str:
    """Demande une mise en relation. Si l'autre l'avait déjà demandée, elle est acceptée."""
    exiger_membre(supabase, user_id)
    if cible_id == user_id or profil_de(supabase, cible_id) is None:
        raise HTTPException(status_code=404, detail="Membre introuvable")
    etat = etat_relation(_relations_de(supabase, user_id), user_id, cible_id)
    if etat == "demande_recue":
        return accepter_relation(supabase, user_id, cible_id)
    if etat == "aucune":
        supabase.table("reseau_relations").upsert(
            {"demandeur_id": user_id, "cible_id": cible_id, "etat": "demande"},
            on_conflict="demandeur_id,cible_id",
            ignore_duplicates=True,
        ).execute()
        return "demande_envoyee"
    return etat


def accepter_relation(supabase: Client, user_id: str, demandeur_id: str) -> str:
    exiger_membre(supabase, user_id)
    supabase.table("reseau_relations").update({"etat": "acceptee"}).eq(
        "demandeur_id", demandeur_id
    ).eq("cible_id", user_id).execute()
    return etat_relation(_relations_de(supabase, user_id), user_id, demandeur_id)


def retirer_relation(supabase: Client, user_id: str, autre_id: str) -> None:
    """Retire la relation, refuse la demande reçue ou annule la demande envoyée."""
    for demandeur, cible in ((user_id, autre_id), (autre_id, user_id)):
        supabase.table("reseau_relations").delete().eq("demandeur_id", demandeur).eq(
            "cible_id", cible
        ).execute()


def recommander(supabase: Client, user_id: str, cible_id: str, domaine: str, texte: str) -> None:
    exiger_membre(supabase, user_id)
    if cible_id == user_id or profil_de(supabase, cible_id) is None:
        raise HTTPException(status_code=404, detail="Membre introuvable")
    texte = texte.strip()
    if not texte:
        raise HTTPException(status_code=422, detail="Écrivez votre recommandation.")
    supabase.table("reseau_recommandations").upsert(
        {"auteur_id": user_id, "cible_id": cible_id, "domaine": domaine, "texte": texte},
        on_conflict="auteur_id,cible_id,domaine",
    ).execute()


# ---------------------------------------------------------------------------
# Le profil d'un membre, vu par un autre
# ---------------------------------------------------------------------------


def _niveau(nb_messages: int) -> int:
    """Engagement dans un groupe, de 1 (discret) à 5 (très actif)."""
    return 1 + sum(1 for seuil in (1, 4, 10, 25) if nb_messages >= seuil)


def badges(profil: dict, *, demande: bool) -> list[str]:
    """Les distinctions affichées sur un profil. Le front porte les libellés."""
    rendus = []
    if (profil.get("numero") or RANG_FONDATEUR + 1) <= RANG_FONDATEUR:
        rendus.append("fondateur")
    if int(profil.get("points") or 0) >= SEUIL_GRAND_AIDANT:
        rendus.append("grand_aidant")
    if demande:
        rendus.append("ose_demander")
    return rendus


def profil_complet(supabase: Client, user_id: str, cible_id: str) -> dict:
    """Tout ce que la page de profil montre au-delà de la carte.

    L'activité et les groupes d'un membre ne sont montrés que dans les canaux
    que l'appelant partage avec lui : un profil ne doit pas servir à lire ce qui
    se dit dans un groupe privé où l'on n'est pas.
    """
    exiger_membre(supabase, user_id)
    cible = profil_de(supabase, cible_id)
    if cible is None:
        raise HTTPException(status_code=404, detail="Membre introuvable")

    relations = _relations_de(supabase, cible_id)
    relies = _relies(relations, cible_id)
    recos = (
        supabase.table("reseau_recommandations")
        .select("*")
        .eq("cible_id", cible_id)
        .order("created_at", desc=True)
        .limit(50)
        .execute()
        .data
        or []
    )

    def adhesions_de(uid: str) -> set[str]:
        lignes = (
            supabase.table("reseau_canal_membres")
            .select("canal_id")
            .eq("user_id", uid)
            .eq("etat", "membre")
            .execute()
            .data
            or []
        )
        return {a["canal_id"] for a in lignes}

    communs = adhesions_de(cible_id) & adhesions_de(user_id)
    canaux: list[dict] = []
    for lot in par_lots(communs):
        canaux += _lignes(supabase.table("reseau_canaux").select("*").in_("id", lot))
    canaux = [c for c in canaux if c["genre"] != "direct"]
    par_id = {c["id"]: c for c in canaux}

    ecrits = (
        supabase.table("reseau_messages")
        .select("*")
        .eq("auteur_id", cible_id)
        .order("created_at", desc=True)
        .limit(300)
        .execute()
        .data
        or []
    )
    compte = Counter(m["canal_id"] for m in ecrits)
    demande = any(m.get("demande_aide") for m in ecrits)

    activite: list[dict] = []
    for m in ecrits:
        if m["canal_id"] not in par_id:
            continue
        genre = (
            "demande" if m.get("demande_aide") else "reponse" if m.get("parent_id") else "message"
        )
        activite.append(
            {
                "genre": genre,
                "canalId": m["canal_id"],
                "texte": m["texte"][:200],
                "creeLe": m["created_at"],
            }
        )
    donnees = (
        supabase.table("reseau_recommandations")
        .select("*")
        .eq("auteur_id", cible_id)
        .order("created_at", desc=True)
        .limit(5)
        .execute()
        .data
        or []
    )
    activite += [
        {
            "genre": "recommandation",
            "membreId": r["cible_id"],
            "texte": r["texte"][:200],
            "creeLe": r["created_at"],
        }
        for r in donnees
    ]
    moi = profil_de(supabase, user_id) or {}
    visibles = set(audiences_de(moi)) if moi else set()
    partagees = (
        supabase.table("reseau_infos")
        .select("*")
        .eq("auteur_id", cible_id)
        .order("created_at", desc=True)
        .limit(5)
        .execute()
        .data
        or []
    )
    activite += [
        {
            "genre": "info",
            "audience": i["audience"],
            "texte": i["texte"][:200],
            "creeLe": i["created_at"],
        }
        for i in partagees
        if i["audience"] in visibles or cible_id == user_id
    ]
    activite.sort(key=lambda a: a["creeLe"], reverse=True)

    mes_relations = _relations_de(supabase, user_id) if cible_id != user_id else relations
    miens = set(_relies(mes_relations, user_id))
    membres = _membres_par_canal(supabase, list(par_id))
    return {
        "userId": cible_id,
        "relations": relies,
        "relationsCommunes": [r for r in relies if r in miens] if cible_id != user_id else [],
        "maRelation": (
            "moi" if cible_id == user_id else etat_relation(mes_relations, user_id, cible_id)
        ),
        "recommandations": [
            {
                "id": r["id"],
                "auteurId": r["auteur_id"],
                "domaine": r["domaine"],
                "texte": r["texte"],
                "creeLe": r["created_at"],
            }
            for r in recos
        ],
        "groupes": [
            {
                **_vue_canal(c, user_id),
                "nbMembres": sum(1 for m in membres.get(c["id"], []) if m["etat"] == "membre"),
                "niveau": _niveau(compte.get(c["id"], 0)),
            }
            for c in sorted(canaux, key=lambda c: (c["genre"] != "discussion", c["nom"].lower()))
        ],
        "activite": activite[:5],
        "badges": badges(cible, demande=demande),
    }


# ---------------------------------------------------------------------------
# Pour vous : ce que seul le serveur sait
# ---------------------------------------------------------------------------


def pour_vous(supabase: Client, user_id: str) -> dict:
    """Les coups de pouce qui demandent la base : le reste se calcule sur l'annuaire."""
    exiger_membre(supabase, user_id)
    depuis = (maintenant() - timedelta(days=30)).isoformat()

    relations = (
        supabase.table("reseau_relations")
        .select("demandeur_id, created_at")
        .eq("cible_id", user_id)
        .eq("etat", "demande")
        .order("created_at", desc=True)
        .limit(10)
        .execute()
        .data
        or []
    )

    # Réponses reçues à mes demandes d'aide, pas encore remerciées.
    mes_demandes = (
        supabase.table("reseau_messages")
        .select("id, canal_id, texte")
        .eq("auteur_id", user_id)
        .eq("demande_aide", True)
        .gt("created_at", depuis)
        .order("created_at", desc=True)
        .limit(20)
        .execute()
        .data
        or []
    )
    a_remercier: list[dict] = []
    if mes_demandes:
        reponses = (
            supabase.table("reseau_messages")
            .select("*")
            .in_("parent_id", [d["id"] for d in mes_demandes])
            .order("created_at", desc=True)
            .limit(60)
            .execute()
            .data
            or []
        )
        notees = {
            a["message_id"]
            for a in supabase.table("reseau_avis")
            .select("message_id")
            .eq("auteur_id", user_id)
            .order("message_id")
            .limit(_PAGE)
            .execute()
            .data
            or []
        }
        vus: set[str] = set()
        for r in reponses:
            auteur = r.get("auteur_id")
            if not auteur or auteur == user_id or r["id"] in notees or auteur in vus:
                continue
            vus.add(auteur)
            a_remercier.append(
                {
                    "messageId": r["id"],
                    "auteurId": auteur,
                    "canalId": r["canal_id"],
                    "texte": r["texte"][:200],
                }
            )

    # Demandes d'aide pour lesquelles Monumia m'a désigné, sans réponse de ma part.
    designe = (
        supabase.table("reseau_messages")
        .select("*")
        .contains("prevenus", [user_id])
        .eq("demande_aide", True)
        .gt("created_at", depuis)
        .order("created_at", desc=True)
        .limit(10)
        .execute()
        .data
        or []
    )
    repondues: set[str] = set()
    if designe:
        miennes = _lignes(
            supabase.table("reseau_messages")
            .select("parent_id")
            .eq("auteur_id", user_id)
            .in_("parent_id", [d["id"] for d in designe])
        )
        repondues = {str(m["parent_id"]) for m in miennes}

    # Mes adhésions qui appellent un geste : les groupes que j'administre (leurs
    # demandes d'entrée) et ceux où l'on m'invite.
    miennes = (
        supabase.table("reseau_canal_membres")
        .select("*")
        .eq("user_id", user_id)
        .in_("etat", ["membre", "invite"])
        .execute()
        .data
        or []
    )
    tenus = [a["canal_id"] for a in miennes if _role(a) == "admin"]
    invite_par = {a["canal_id"]: a.get("invite_par") for a in miennes if a["etat"] == "invite"}
    groupes_vus: dict[str, dict] = {}
    for lot in par_lots([*tenus, *invite_par]):
        for g in _lignes(
            supabase.table("reseau_canaux").select("*").eq("genre", "groupe").in_("id", lot)
        ):
            groupes_vus[g["id"]] = g
    membres_des_groupes = _membres_par_canal(supabase, list(groupes_vus))
    adhesions = [
        {"canalId": canal_id, "canalNom": groupes_vus[canal_id]["nom"], "userId": m["user_id"]}
        for canal_id in tenus
        if canal_id in groupes_vus
        for m in membres_des_groupes.get(canal_id, [])
        if m["etat"] == "demande"
    ]
    invitations = [
        {
            "canalId": canal_id,
            "canalNom": groupes_vus[canal_id]["nom"],
            "description": groupes_vus[canal_id].get("description") or "",
            "prive": bool(groupes_vus[canal_id].get("prive")),
            "parId": par,
            "nbMembres": sum(
                1 for m in membres_des_groupes.get(canal_id, []) if m["etat"] == "membre"
            ),
        }
        for canal_id, par in invite_par.items()
        if canal_id in groupes_vus
    ]
    return {
        "demandesRelation": [r["demandeur_id"] for r in relations],
        "aRemercier": a_remercier[:3],
        "besoinDeVous": [
            {
                "messageId": d["id"],
                "canalId": d["canal_id"],
                "auteurId": d.get("auteur_id"),
                "texte": d["texte"][:200],
            }
            for d in designe
            if d["id"] not in repondues and d.get("auteur_id")
        ][:3],
        "adhesions": adhesions,
        "invitations": invitations,
    }
