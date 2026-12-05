"""Peuple Monumia Réseau de membres et d'échanges de DÉMONSTRATION.

    uv run python scripts/peupler_reseau.py            # peuple
    uv run python scripts/peupler_reseau.py --retirer  # retire tout ce que le script a créé

Base LOCALE seulement : le script refuse de tourner si `SUPABASE_URL` ne pointe
pas sur cette machine. Il crée de vrais comptes (auth + `users`), reconnaissables
à leur adresse `demo-reseau-<clé>@exemple.test`, puis passe par les fonctions de
`services/reseau.py` : les points, les notes, les non-lus et les discussions de
territoire sont donc ceux que le produit aurait calculés. Seules les dates sont
reculées après coup, pour étaler un mois d'échanges.

Les membres déjà présents (les vrais comptes de la base) reçoivent de quoi voir
l'écran « Pour vous » vivant : deux demandes de relation, un message direct,
une recommandation, et des candidats dans les groupes qu'ils ont créés.
"""

from __future__ import annotations

import argparse
import os
import secrets
import sys
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from services import reseau  # noqa: E402

DOMAINE_EMAIL = "exemple.test"
PREFIXE_EMAIL = "demo-reseau-"

# clé, nom affiché, lieu, commune (INSEE), genre, protection, statut, cherche, apporte,
# phrase cherchée, phrase apportée, époque, travaux, aides, ouverture, prochain chantier,
# arrivée (jours)
MEMBRES: list[tuple] = [
    (
        "helene",
        "Hélène de V.",
        "Château de la Motte-Beaulieu",
        "77333",
        "chateau",
        "inscrit",
        "prive",
        ["ouverture_public", "communication"],
        ["financement", "drac_abf"],
        "Ouvrir les jardins au public l'été prochain",
        "Un dossier DRAC et une souscription Fondation du patrimoine en 2024",
        "XVIIe siècle",
        ["toiture", "maconnerie"],
        ["drac", "fondation_patrimoine"],
        "projet",
        "Les douves",
        58,
    ),
    (
        "louis",
        "Louis M.",
        "Prieuré Saint-Aubin",
        "77316",
        "abbaye",
        "classe",
        "prive",
        ["travaux", "financement"],
        ["jardins"],
        "Refaire la toiture de l'abbatiale",
        "La remise en état d'un jardin de simples",
        "XIIe siècle",
        ["jardins"],
        ["region"],
        "saison",
        "La toiture de l'abbatiale",
        55,
    ),
    (
        "paul",
        "Paul R.",
        "Château de Rochebrune",
        "63113",
        "chateau",
        "classe",
        "prive",
        ["juridique"],
        ["travaux", "financement"],
        "Monter une SCI familiale",
        "Dix ans de chantier sur le donjon",
        "XIIIe siècle",
        ["toiture", "charpente", "maconnerie"],
        ["drac", "region", "departement"],
        "saison",
        "La courtine nord",
        54,
    ),
    (
        "claire",
        "Claire B.",
        "Manoir de Kerlouan",
        "29232",
        "manoir",
        "inscrit",
        "prive",
        ["communication"],
        ["evenements", "hebergement"],
        "Faire connaître le manoir hors saison",
        "Quinze mariages par an depuis 2019",
        "XVIe siècle",
        ["interieurs", "normes"],
        ["region"],
        "oui",
        "L'aile est",
        52,
    ),
    (
        "anne",
        "Anne L.",
        "Église Saint-Martin",
        "89446",
        "eglise",
        "classe",
        "public",
        ["travaux", "financement"],
        ["drac_abf", "ouverture_public"],
        "Restaurer les vitraux du chœur",
        "Vingt ans d'échanges avec l'architecte des bâtiments de France",
        "XIIe siècle",
        ["toiture", "maconnerie"],
        ["drac", "departement", "loto_patrimoine"],
        "oui",
        "Les vitraux du chœur",
        50,
    ),
    (
        "jeanne",
        "Jeanne T.",
        "Château de la Bourdaisière-Neuve",
        "37003",
        "chateau",
        "inscrit",
        "prive",
        ["hebergement"],
        ["ouverture_public", "communication"],
        "Créer trois chambres d'hôtes",
        "Passer de 4 000 à 22 000 visiteurs en cinq ans",
        "XVIe siècle",
        ["toiture", "interieurs"],
        ["region", "mecenat"],
        "oui",
        "Les communs",
        47,
    ),
    (
        "marc",
        "Marc D.",
        "Hôtel de Lussan",
        "33063",
        "autre",
        "abords",
        "prive",
        ["drac_abf"],
        ["juridique"],
        "Comprendre l'avis de l'ABF sur mes menuiseries",
        "Le montage d'un fonds de dotation",
        "XVIIIe siècle",
        ["menuiseries"],
        [],
        "non",
        "Les menuiseries sur rue",
        45,
    ),
    (
        "bertrand",
        "Bertrand F.",
        "Château de Villiers-le-Bois",
        "77186",
        "chateau",
        "inscrit",
        "prive",
        ["evenements"],
        ["jardins", "ouverture_public"],
        "Accueillir des séminaires en semaine",
        "Un parc à l'anglaise rouvert au public, label Jardin remarquable",
        "XVIIIe siècle",
        ["jardins", "toiture"],
        ["region", "fondation_patrimoine"],
        "saison",
        "L'orangerie",
        43,
    ),
    (
        "sophie",
        "Sophie G.",
        "Abbaye de Valmont-sur-Seine",
        "77379",
        "abbaye",
        "classe",
        "asso",
        ["financement", "communication"],
        ["travaux", "evenements"],
        "Financer la restauration du cloître",
        "Des chantiers de bénévoles chaque été depuis huit ans",
        "XIIIe siècle",
        ["maconnerie", "charpente"],
        ["drac", "mecenat"],
        "saison",
        "Le cloître",
        41,
    ),
    (
        "antoine",
        "Antoine P.",
        "Manoir de la Haute-Borde",
        "77288",
        "manoir",
        "non_protege",
        "prive",
        ["drac_abf", "financement"],
        ["juridique"],
        "Savoir si une inscription vaut le coup",
        "Une donation-partage avec démembrement, vécue de l'intérieur",
        "XVIIe siècle",
        [],
        [],
        "non",
        "La charpente du logis",
        38,
    ),
    (
        "camille",
        "Camille R.",
        "Château de Montceaux-le-Vieux",
        "77284",
        "chateau",
        "classe",
        "prive",
        ["travaux"],
        ["financement", "communication"],
        "Trouver un maître d'œuvre pour les façades",
        "Une campagne de mécénat participatif bouclée en six semaines",
        "XVIe siècle",
        ["toiture"],
        ["drac", "mecenat", "loto_patrimoine"],
        "projet",
        "Les façades sur cour",
        36,
    ),
    (
        "isabelle",
        "Isabelle N.",
        "Domaine de Grandchamp",
        "78517",
        "chateau",
        "inscrit",
        "prive",
        ["financement"],
        ["hebergement", "evenements"],
        "Trouver un mécène d'entreprise pour l'orangerie",
        "Douze chambres d'hôtes ouvertes à l'année",
        "XIXe siècle",
        ["interieurs", "normes"],
        ["region"],
        "oui",
        "L'orangerie",
        34,
    ),
    (
        "etienne",
        "Étienne C.",
        "Hôtel de Marsilly",
        "78646",
        "autre",
        "abords",
        "prive",
        ["juridique", "drac_abf"],
        ["travaux"],
        "Comprendre la fiscalité des travaux en abords",
        "Une façade sur rue refaite en pierre de taille",
        "XVIIIe siècle",
        ["maconnerie", "menuiseries"],
        [],
        "non",
        "La cage d'escalier",
        33,
    ),
    (
        "mathilde",
        "Mathilde A.",
        "Chapelle Sainte-Avoye",
        "91223",
        "eglise",
        "inscrit",
        "asso",
        ["financement", "travaux"],
        ["communication", "evenements"],
        "Sauver la charpente avant l'hiver",
        "Des concerts qui remplissent la chapelle dix fois par an",
        "XVe siècle",
        ["toiture"],
        ["fondation_patrimoine"],
        "saison",
        "La charpente",
        31,
    ),
    (
        "guillaume",
        "Guillaume H.",
        "Château de Saint-Aubin-sur-Loire",
        "49328",
        "chateau",
        "classe",
        "prive",
        ["ouverture_public"],
        ["travaux", "drac_abf"],
        "Ouvrir à la visite sans y laisser mes week-ends",
        "Trois tranches de travaux menées avec la DRAC",
        "XVe siècle",
        ["toiture", "charpente", "maconnerie"],
        ["drac", "region", "departement"],
        "projet",
        "Le pont dormant",
        29,
    ),
    (
        "lucie",
        "Lucie V.",
        "Manoir du Bois-Clair",
        "14047",
        "manoir",
        "inscrit",
        "prive",
        ["hebergement", "communication"],
        ["jardins"],
        "Lancer deux gîtes dans les communs",
        "Un verger conservatoire de pommiers à cidre",
        "XVIe siècle",
        ["jardins"],
        ["departement"],
        "saison",
        "Les communs",
        27,
    ),
    (
        "henri",
        "Henri de S.",
        "Château de Puylaurens-le-Haut",
        "11069",
        "chateau",
        "classe",
        "prive",
        ["financement", "ouverture_public"],
        ["travaux"],
        "Financer la mise en sécurité des remparts",
        "Le suivi d'un chantier de consolidation en site escarpé",
        "XIIIe siècle",
        ["maconnerie"],
        ["drac", "region"],
        "saison",
        "Les remparts",
        25,
    ),
    (
        "marie",
        "Marie-Odile K.",
        "Maison Kœnig",
        "68066",
        "autre",
        "spr",
        "prive",
        ["travaux"],
        ["drac_abf", "juridique"],
        "Refaire un colombage sans dénaturer la façade",
        "Un permis obtenu en site patrimonial remarquable",
        "XVIe siècle",
        ["menuiseries", "interieurs"],
        [],
        "non",
        "Le colombage sur cour",
        23,
    ),
    (
        "francois",
        "François B.",
        "Abbaye de Montbard-la-Forêt",
        "21231",
        "abbaye",
        "classe",
        "asso",
        ["communication", "evenements"],
        ["financement", "ouverture_public"],
        "Faire venir les scolaires",
        "Un fonds de dotation et quarante mécènes locaux",
        "XIIe siècle",
        ["toiture", "maconnerie", "charpente"],
        ["drac", "region", "mecenat"],
        "oui",
        "Le dortoir des convers",
        21,
    ),
    (
        "pauline",
        "Pauline M.",
        "Château de la Roche-Fleurie",
        "49007",
        "chateau",
        "inscrit",
        "prive",
        ["evenements", "hebergement"],
        ["communication"],
        "Démarrer les mariages l'an prochain",
        "8 000 abonnés gagnés sur Instagram en racontant le chantier",
        "XIXe siècle",
        ["interieurs"],
        [],
        "projet",
        "La salle de réception",
        19,
    ),
    (
        "jacques",
        "Jacques T.",
        "Église Saint-Loup",
        "10387",
        "eglise",
        "inscrit",
        "public",
        ["financement"],
        ["travaux", "drac_abf"],
        "Boucler le plan de financement du clocher",
        "La restauration d'un beffroi et de ses cloches",
        "XVIe siècle",
        ["charpente", "toiture"],
        ["drac", "departement"],
        "oui",
        "Le clocher",
        17,
    ),
    (
        "valerie",
        "Valérie D.",
        "Bastide de la Tour d'Argens",
        "13001",
        "manoir",
        "inscrit",
        "prive",
        ["jardins"],
        ["evenements", "hebergement"],
        "Restaurer un jardin en terrasses",
        "Des séminaires d'entreprise toute l'année",
        "XVIIe siècle",
        ["toiture", "normes"],
        ["region"],
        "oui",
        "Les terrasses",
        15,
    ),
    (
        "olivier",
        "Olivier S.",
        "Château de Vaudémont-le-Sec",
        "51454",
        "chateau",
        "non_protege",
        "prive",
        ["drac_abf", "travaux"],
        ["financement"],
        "Demander une protection au titre des monuments historiques",
        "Un prêt et une subvention régionale montés ensemble",
        "XVIIIe siècle",
        ["toiture"],
        ["region"],
        "non",
        "Les toitures des pavillons",
        13,
    ),
    (
        "ines",
        "Inès B.",
        "Hôtel de Clary",
        "30334",
        "autre",
        "spr",
        "prive",
        ["hebergement"],
        ["communication", "ouverture_public"],
        "Ouvrir quatre chambres en cœur de ville",
        "Des visites guidées menées avec l'office de tourisme",
        "XVIIe siècle",
        ["interieurs", "menuiseries"],
        [],
        "saison",
        "Les décors peints",
        11,
    ),
    (
        "thomas",
        "Thomas L.",
        "Prieuré de Saint-Germer",
        "60612",
        "abbaye",
        "classe",
        "prive",
        ["financement", "travaux"],
        ["jardins"],
        "Monter un dossier Loto du patrimoine",
        "Un potager de moines reconstitué d'après les archives",
        "XIIe siècle",
        ["maconnerie"],
        ["drac"],
        "saison",
        "La salle capitulaire",
        9,
    ),
    (
        "celine",
        "Céline R.",
        "Manoir de la Sauvagère",
        "24520",
        "manoir",
        "inscrit",
        "prive",
        ["communication", "ouverture_public"],
        ["hebergement"],
        "Remplir le manoir en dehors de l'été",
        "Cinq gîtes classés, complets de mai à septembre",
        "XVe siècle",
        ["toiture", "interieurs"],
        ["departement"],
        "saison",
        "Le pigeonnier",
        7,
    ),
    (
        "nicolas",
        "Nicolas J.",
        "Château de Thoury-en-Gâtinais",
        "45208",
        "chateau",
        "inscrit",
        "prive",
        ["travaux", "jardins"],
        ["evenements"],
        "Curer les douves sans abîmer les berges",
        "Un festival de musique ancienne chaque mois de juin",
        "XVIIe siècle",
        ["jardins"],
        [],
        "saison",
        "Les douves",
        5,
    ),
    (
        "agathe",
        "Agathe P.",
        "Chapelle des Pénitents",
        "84007",
        "eglise",
        "classe",
        "asso",
        ["travaux"],
        ["financement", "communication"],
        "Restaurer un décor peint du XVIIe",
        "Une souscription publique menée avec la Fondation du patrimoine",
        "XVIIe siècle",
        ["interieurs"],
        ["drac", "fondation_patrimoine"],
        "oui",
        "Le retable",
        3,
    ),
]

# Les groupes : clé, créateur, nom, phrase, privé, création (jours), membres.
GROUPES: list[tuple] = [
    (
        "toitures",
        "louis",
        "Toitures et charpentes",
        "Couvreurs, charpentiers, devis et retours de chantier",
        False,
        40,
        ["paul", "anne", "mathilde", "jacques", "guillaume", "camille", "olivier"],
    ),
    (
        "mariages",
        "claire",
        "Mariages et réceptions",
        "Ceux qui louent leur lieu : contrats, tarifs, voisinage",
        True,
        37,
        ["isabelle", "valerie", "pauline", "nicolas"],
    ),
    (
        "gatinais",
        "helene",
        "Seine-et-Marne et Gâtinais",
        "Les lieux du sud de l'Île-de-France, pour s'entraider en voisins",
        False,
        35,
        ["louis", "bertrand", "sophie", "antoine", "camille", "nicolas"],
    ),
    (
        "jardins",
        "bertrand",
        "Parcs et jardins historiques",
        "Plans de gestion, jardiniers, labels et ouverture au public",
        False,
        30,
        ["louis", "lucie", "valerie", "thomas", "nicolas"],
    ),
    (
        "eglises",
        "anne",
        "Petites églises rurales",
        "Communes et associations qui portent une église ou une chapelle",
        True,
        26,
        ["jacques", "mathilde", "agathe"],
    ),
    (
        "drac",
        "paul",
        "Premier dossier DRAC",
        "On s'explique les étapes, sans jargon",
        False,
        22,
        ["antoine", "olivier", "henri", "thomas", "camille", "marie"],
    ),
]


def _local(url: str) -> bool:
    return (urlparse(url).hostname or "") in ("127.0.0.1", "localhost", "host.docker.internal")


def _maintenant() -> datetime:
    return datetime.now(UTC)


class Peuplement:
    """Le scénario. `creer_compte(clé, prénom, nom, email) -> id` est fourni par l'appelant."""

    def __init__(self, supabase: Any, creer_compte: Callable[[str, str, str, str], str]) -> None:
        self.s = supabase
        self.creer_compte = creer_compte
        self.ids: dict[str, str] = {}
        self.profils: dict[str, dict] = {}
        self.depart = _maintenant()

    # -- outils ------------------------------------------------------------

    def quand(self, jours: float) -> str:
        return (self.depart - timedelta(days=jours)).isoformat()

    def dater(self, table: str, ident: str, jours: float, colonne: str = "id") -> None:
        self.s.table(table).update({"created_at": self.quand(jours)}).eq(colonne, ident).execute()

    def canal(self, cle: str) -> str | None:
        lignes = self.s.table("reseau_canaux").select("id").eq("cle", cle).limit(1).execute().data
        return lignes[0]["id"] if lignes else None

    def dernier_message_equipe(self, canal_id: str) -> str | None:
        lignes = (
            self.s.table("reseau_messages")
            .select("id, auteur_id, created_at")
            .eq("canal_id", canal_id)
            .order("created_at", desc=True)
            .limit(5)
            .execute()
            .data
            or []
        )
        return next((m["id"] for m in lignes if m.get("auteur_id") is None), None)

    def dire(
        self,
        qui: str,
        canal_id: str,
        texte: str,
        jours: float,
        *,
        demande: bool = False,
        parent: str | None = None,
    ) -> str:
        message = reseau.poster(
            self.s, self.ids[qui], canal_id, texte, demande_aide=demande, parent_id=parent
        )["message"]
        self.dater("reseau_messages", message["id"], jours)
        return message["id"]

    def reagir(self, message_id: str, emoji: str, *qui: str) -> None:
        for cle in qui:
            reseau.reagir(self.s, self.ids[cle], message_id, emoji)

    def relier(self, a: str, b: str) -> None:
        reseau.demander_relation(self.s, self.ids[a], self.ids[b])
        reseau.accepter_relation(self.s, self.ids[b], self.ids[a])

    # -- étapes ------------------------------------------------------------

    def membres(self) -> None:
        for (cle, nom, lieu, insee, genre, protection, statut, cherche, apporte, phrase_c, phrase_a,
             epoque, travaux, aides, ouverture, prochain, arrivee) in MEMBRES:  # fmt: skip
            prenom = nom.split(" ")[0]
            self.ids[cle] = self.creer_compte(
                cle, prenom, "(démonstration)", f"{PREFIXE_EMAIL}{cle}@{DOMAINE_EMAIL}"
            )
            profil = reseau.enregistrer_profil(
                self.s,
                self.ids[cle],
                {
                    "nom": nom,
                    "lieu": lieu,
                    "code_insee": insee,
                    "genre_lieu": genre,
                    "protection": protection,
                    "statut": statut,
                    "cherche": cherche,
                    "apporte": apporte,
                    "cherche_phrase": phrase_c,
                    "apporte_phrase": phrase_a,
                    "bio": (
                        f"{lieu}, {epoque}. Nous l'avons repris il y a quelques années et nous "
                        f"avançons chantier après chantier. En ce moment : {phrase_c[0].lower()}{phrase_c[1:]}."
                    ),
                    "epoque": epoque,
                    "travaux": travaux,
                    "aides": aides,
                    "ouverture": ouverture,
                    "prochain_chantier": prochain,
                    "parcours_fait": True,
                },
            )
            self.profils[cle] = profil
            self.dater("reseau_profils", self.ids[cle], arrivee, colonne="user_id")
            national = self.canal("nat")
            if national and (bienvenue := self.dernier_message_equipe(national)):
                self.dater("reseau_messages", bienvenue, arrivee)
            print(f"  + {nom}, {lieu} ({profil.get('commune') or 'sans commune'})")

    def tout_le_reseau(self) -> None:
        nat = self.canal("nat")
        assert nat, "La discussion nationale devrait exister après la première entrée."
        dire, reagir = self.dire, self.reagir

        m = dire(
            "paul",
            nat,
            "Bonjour à tous. Quelqu'un a-t-il déjà fait intervenir un tailleur de pierre sur un donjon du XIIIe ? Je cherche un nom sérieux en Auvergne.",
            24,
        )
        dire(
            "henri",
            nat,
            "Nous avons travaillé avec un atelier de Lozère qui se déplace. Je vous envoie ses coordonnées en message.",
            23.9,
            parent=m,
        )
        reagir(m, "👍", "louis", "anne")

        d = dire(
            "louis",
            nat,
            "Je cherche un conseil : refaire la toiture de l'abbatiale en lauzes. Quelqu'un est passé par là ? Je ne sais pas par quel bout prendre le sujet.",
            21,
            demande=True,
        )
        r1 = dire(
            "paul",
            nat,
            "Oui, sur le donjon. Comptez dix-huit mois entre le diagnostic et la fin du chantier, et faites faire le diagnostic avant de demander le moindre devis : la DRAC le demandera de toute façon.",
            20.9,
            parent=d,
        )
        r2 = dire(
            "anne",
            nat,
            "Pour les lauzes, demandez à l'architecte des bâtiments de France s'il accepte une part de réemploi. Chez nous cela a fait baisser la facture d'un quart.",
            20.6,
            parent=d,
        )
        dire(
            "louis",
            nat,
            "Merci à tous les deux, c'est exactement ce qu'il me fallait. Je commence par le diagnostic.",
            20.3,
            parent=d,
        )
        reseau.remercier(self.s, self.ids["louis"], r1, 5)
        reseau.remercier(self.s, self.ids["louis"], r2, 5)
        reagir(d, "🙏", "sophie", "mathilde")
        reagir(r1, "👍", "louis", "guillaume", "camille")

        m = dire(
            "claire",
            nat,
            "Bilan de saison au manoir : quinze mariages, zéro plainte du voisinage depuis que nous coupons la musique à une heure et que nous prévenons la mairie en début d'année. Si cela peut servir à quelqu'un.",
            18,
        )
        reagir(m, "👍", "pauline", "valerie", "isabelle", "nicolas")
        reagir(m, "❤️", "jeanne")

        d = dire(
            "jeanne",
            nat,
            "Je cherche un conseil : quelle billetterie en ligne pour un château qui reçoit 20 000 visiteurs ? Nous vendons encore tout au guichet.",
            16,
            demande=True,
        )
        r1 = dire(
            "francois",
            nat,
            "Nous sommes passés à une billetterie en ligne il y a deux ans : un tiers des entrées se vend désormais la veille. Le plus long a été de former les bénévoles, pas de brancher l'outil.",
            15.9,
            parent=d,
        )
        r2 = dire(
            "ines",
            nat,
            "Regardez aussi ce que propose votre office de tourisme : le nôtre vend nos visites sans commission.",
            15.7,
            parent=d,
        )
        reseau.remercier(self.s, self.ids["jeanne"], r1, 4)
        reseau.remercier(self.s, self.ids["jeanne"], r2, 5)

        m = dire(
            "sophie",
            nat,
            "Le chantier de bénévoles de cet été est complet : trente personnes pendant trois semaines sur le mur du cloître. Si certains veulent savoir comment on s'organise (assurance, encadrement, repas), je raconte volontiers.",
            13,
        )
        reagir(m, "👍", "mathilde", "thomas", "agathe", "francois")
        dire(
            "thomas",
            nat,
            "Très preneur. Vous passez par une association de chantiers ou vous recrutez vous-mêmes ?",
            12.9,
            parent=m,
        )
        dire(
            "sophie",
            nat,
            "Par une association, qui fournit l'encadrant technique. Sans elle, nous n'aurions pas osé.",
            12.8,
            parent=m,
        )

        d = dire(
            "marc",
            nat,
            "Je cherche un conseil : l'ABF refuse mes menuiseries en double vitrage alors que la maison n'est qu'en abords. Quelqu'un a-t-il obtenu un accord, et comment ?",
            11,
            demande=True,
        )
        r1 = dire(
            "marie",
            nat,
            "En site patrimonial remarquable, nous avons obtenu un accord avec du double vitrage mince et des petits bois rapportés. Le dessin du menuisier, joint à la demande, a tout changé.",
            10.9,
            parent=d,
        )
        dire(
            "etienne",
            nat,
            "Même expérience à Versailles : demandez un rendez-vous sur place avant de déposer, pas après le refus.",
            10.7,
            parent=d,
        )
        reseau.remercier(self.s, self.ids["marc"], r1, 5)
        reagir(r1, "🙏", "marc", "antoine")

        m = dire(
            "camille",
            nat,
            "Bonne nouvelle du jour : la DRAC vient de valider notre première tranche. Merci à ceux qui m'avaient relu le dossier ici il y a un mois.",
            8,
        )
        reagir(m, "❤️", "helene", "paul", "louis", "sophie", "guillaume")
        reagir(m, "👋", "olivier")

        d = dire(
            "antoine",
            nat,
            "Je cherche un conseil : le manoir n'est pas protégé. Une inscription au titre des monuments historiques vaut-elle les contraintes ? J'hésite depuis un an.",
            6,
            demande=True,
        )
        r1 = dire(
            "olivier",
            nat,
            "Je me pose la même question. Ce qui m'a décidé à demander : sans protection, aucune aide de la DRAC, et la déduction fiscale des travaux n'existe pas.",
            5.9,
            parent=d,
        )
        r2 = dire(
            "helene",
            nat,
            "Les contraintes sont réelles mais prévisibles. Chez nous, l'inscription a surtout ouvert la porte de la Fondation du patrimoine et de la région. Appelez la DRAC pour un premier avis, cela n'engage à rien.",
            5.6,
            parent=d,
        )
        reseau.remercier(self.s, self.ids["antoine"], r2, 5)
        reagir(r1, "👍", "antoine")

        dire(
            "guillaume",
            nat,
            "Question pratique : comment faites-vous pour ouvrir à la visite sans y passer tous vos week-ends ? Je cherche un modèle qui tienne avec un salarié à mi-temps.",
            4,
        )
        dire(
            "lucie",
            nat,
            "Nous venons de planter les quarante derniers pommiers du verger conservatoire. Si quelqu'un cherche des greffons de variétés anciennes, j'en ai.",
            2.5,
        )

        d = dire(
            "isabelle",
            nat,
            "Je cherche un conseil : comment approcher une entreprise pour du mécénat ? J'ai une orangerie à sauver et aucune idée de la somme à demander.",
            0.4,
            demande=True,
        )
        dire(
            "camille",
            nat,
            "Commencez par les entreprises du canton, avec un projet précis et un montant par lot (une fenêtre, une travée). Nous avons bouclé en six semaines comme cela.",
            0.3,
            parent=d,
        )
        dire(
            "francois",
            nat,
            "Et proposez une contrepartie simple : une soirée privée dans le lieu vaut plus qu'un logo sur un panneau.",
            0.2,
            parent=d,
        )

        dire(
            "agathe",
            nat,
            "Bonjour à tous, je découvre le réseau. Nous restaurons un retable du XVIIe à Avignon : si quelqu'un connaît un bon restaurateur de bois doré, je suis preneuse.",
            0.08,
        )

    def territoires(self) -> None:
        idf = self.canal(f"reg:{self.profils['helene']['region_code']}")
        if idf:
            m = self.dire(
                "helene",
                idf,
                "Bonjour aux voisins d'Île-de-France. La région rouvre son aide à la restauration du patrimoine non protégé : quelqu'un a déjà déposé ?",
                19,
            )
            self.dire(
                "antoine",
                idf,
                "Pas encore, mais cela m'intéresse directement. Vous savez s'il faut un architecte du patrimoine ?",
                18.8,
                parent=m,
            )
            self.dire(
                "isabelle",
                idf,
                "Je cherche un couvreur ardoisier disponible avant l'hiver, plutôt dans les Yvelines. Des noms ?",
                12,
            )
            self.dire(
                "etienne",
                idf,
                "Journées du patrimoine : qui ouvre cette année ? Nous hésitons à cause de l'assurance.",
                7,
            )
            self.dire(
                "bertrand",
                idf,
                "Nous ouvrons le parc. Un simple avenant à la responsabilité civile a suffi, demandez-le un mois avant.",
                6.9,
            )
            self.dire(
                "camille",
                idf,
                "Quelqu'un serait partant pour une visite croisée au printemps ? On apprend beaucoup à voir le chantier des autres.",
                1.2,
            )
        seine_et_marne = self.canal(f"dep:{self.profils['helene']['departement_num']}")
        if seine_et_marne:
            self.dire(
                "louis",
                seine_et_marne,
                "Le département a voté son enveloppe patrimoine. Le dossier se dépose en mairie, pas en ligne : je l'ai appris à mes dépens.",
                14,
            )
            self.dire(
                "sophie",
                seine_et_marne,
                "Nous cherchons un échafaudeur habitué aux édifices anciens du côté de Provins. Si vous avez une bonne adresse.",
                9,
            )
            self.dire(
                "bertrand",
                seine_et_marne,
                "Je propose un café entre voisins un samedi matin à Fontainebleau. Qui en serait ?",
                3,
            )
            self.dire(
                "helene",
                seine_et_marne,
                "J'en suis. Disons le premier samedi du mois prochain ?",
                2.9,
            )
        chateaux = self.canal("type:chateau")
        if chateaux:
            self.dire(
                "paul",
                chateaux,
                "Entre châteaux : comment gérez-vous le chauffage des grandes pièces sans vous ruiner ? Nous testons le chauffage par zones.",
                17,
            )
            self.dire(
                "jeanne",
                chateaux,
                "Nous chauffons trois pièces, le reste est hors gel. Les visiteurs comprennent très bien quand on l'explique.",
                16.8,
            )
            self.dire(
                "henri",
                chateaux,
                "Quelqu'un a-t-il fait assurer un château partiellement en ruine ? Les assureurs classiques me renvoient tous vers un courtier.",
                8,
            )
            self.dire(
                "guillaume",
                chateaux,
                "Passez par un courtier spécialisé, c'est plus simple et pas plus cher. Je vous donne le nôtre en message.",
                7.8,
            )
            self.dire(
                "pauline",
                chateaux,
                "Je raconte le chantier chaque semaine en vidéo : c'est ce qui nous a amené nos premiers mécènes. Si certains veulent s'y mettre, je partage ma méthode.",
                1.5,
            )
        public = self.canal("statut:public")
        if public:
            self.dire(
                "anne",
                public,
                "Pour les communes : le Loto du patrimoine accepte les dossiers portés par une mairie, avec une délibération du conseil municipal. Nous l'avons obtenu ainsi.",
                10,
            )
            self.dire(
                "jacques",
                public,
                "Merci, c'est précieux. Nous bouclons le plan de financement du clocher et il nous manque quinze pour cent.",
                9.8,
            )
            self.dire(
                "mathilde",
                public,
                "Côté associations, une convention d'occupation avec la commune rassure beaucoup les financeurs.",
                4,
            )

    def groupes(self) -> None:
        groupes: dict[str, str] = {}
        for cle, createur, nom, phrase, prive, creation, membres in GROUPES:
            canal = reseau.creer_groupe(self.s, self.ids[createur], nom, phrase, prive)
            groupes[cle] = canal["id"]
            self.dater("reseau_canaux", canal["id"], creation)
            if mot := self.dernier_message_equipe(canal["id"]):
                self.dater("reseau_messages", mot, creation)
            for membre in membres:
                reseau.rejoindre_groupe(self.s, self.ids[membre], canal["id"])
                if prive:
                    reseau.trancher_adhesion(
                        self.s, self.ids[createur], canal["id"], self.ids[membre], True
                    )
        dire = self.dire
        g = groupes["toitures"]
        dire(
            "louis",
            g,
            "Pour lancer le groupe : qui a un couvreur à recommander, et dans quelle région ?",
            39,
        )
        dire(
            "paul",
            g,
            "En Auvergne, une entreprise familiale de Riom, très à l'aise avec la lauze et la tuile canal.",
            38.5,
        )
        dire(
            "jacques",
            g,
            "Dans l'Aube nous avons un charpentier qui refait les beffrois à l'ancienne. Délai : huit mois.",
            30,
        )
        dire(
            "mathilde",
            g,
            "Notre charpente est attaquée par la mérule sur deux fermes. Traitement ou remplacement, vous avez fait quoi ?",
            12,
            demande=True,
        )
        dire(
            "guillaume",
            g,
            "Remplacement des abouts et traitement du reste, sur avis d'un bureau d'études bois. Ne vous fiez pas au seul devis du traiteur.",
            11.8,
        )
        dire(
            "camille",
            g,
            "Devis reçu pour les façades et la couverture : je peux le montrer à qui veut comparer les prix au mètre carré.",
            2,
        )
        g = groupes["mariages"]
        dire(
            "claire",
            g,
            "Bienvenue. Je mets ici notre trame de contrat de location, à adapter. Posez vos questions.",
            36,
        )
        dire(
            "pauline", g, "Merci ! Vous demandez quelle caution, et vous imposez un traiteur ?", 18
        )
        dire(
            "claire",
            g,
            "Caution de 2 000 euros et liste de trois traiteurs agréés : ils connaissent les lieux et ne percent pas les murs.",
            17.9,
        )
        dire(
            "nicolas",
            g,
            "Attention au bruit : faites un constat avec la mairie avant la première saison, cela évite les malentendus.",
            6,
        )
        g = groupes["gatinais"]
        dire(
            "helene",
            g,
            "Un groupe pour les voisins du sud de l'Île-de-France. Présentez votre lieu en deux lignes !",
            34,
        )
        dire(
            "bertrand",
            g,
            "Villiers-le-Bois, près de Fontainebleau : un parc à l'anglaise et une orangerie à sauver.",
            33.8,
        )
        dire(
            "antoine",
            g,
            "La Haute-Borde, près de Melun : un manoir non protégé et une charpente fatiguée.",
            30,
        )
        dire(
            "nicolas",
            g,
            "Thoury, juste de l'autre côté de la limite du Loiret. Je cherche une entreprise pour curer des douves, si vous en connaissez une dans le coin.",
            4.5,
            demande=True,
        )
        dire(
            "louis",
            g,
            "Nous avons fait curer le vivier du prieuré il y a deux ans, je vous donne le nom de l'entreprise.",
            4.3,
        )
        dire(
            "sophie",
            g,
            "Qui vient au café des voisins à Fontainebleau ? Bertrand a lancé l'idée dans la discussion du département.",
            2.8,
        )
        g = groupes["jardins"]
        dire(
            "bertrand",
            g,
            "Premier sujet : le plan de gestion. Il nous a coûté 9 000 euros, financés à moitié par la région, et il a tout débloqué ensuite.",
            29,
        )
        dire(
            "valerie",
            g,
            "Je restaure des terrasses en pierre sèche. Quelqu'un a-t-il trouvé des murailleurs formés ?",
            14,
        )
        dire(
            "lucie",
            g,
            "Regardez du côté des associations de pierre sèche, elles tiennent un annuaire d'artisans.",
            13.8,
        )
        dire(
            "thomas",
            g,
            "Pour le potager du prieuré, nous sommes partis d'un inventaire de 1740 retrouvé aux archives départementales. Je conseille d'aller y voir.",
            5,
        )
        g = groupes["eglises"]
        dire(
            "anne",
            g,
            "Un groupe pour celles et ceux qui portent une église avec peu de moyens. Ici on parle délibérations, DETR et souscriptions.",
            25,
        )
        dire(
            "jacques",
            g,
            "La DETR a couvert trente pour cent du clocher. Le dossier part en préfecture avant fin janvier, ne ratez pas la date.",
            20,
        )
        dire(
            "agathe",
            g,
            "Notre souscription a réuni 41 000 euros en un an, dont la moitié en dons de moins de cent euros.",
            2.2,
        )
        g = groupes["drac"]
        dire(
            "paul",
            g,
            "Le principe du groupe : chacun pose la question qu'il n'ose pas poser à la DRAC. Il n'y a pas de question bête.",
            21,
        )
        dire(
            "antoine",
            g,
            "Alors je commence : faut-il un architecte du patrimoine dès la première demande ?",
            20.5,
            demande=True,
        )
        dire(
            "paul",
            g,
            "Pour un édifice classé, oui. Pour un inscrit, un architecte qui a l'habitude du bâti ancien suffit souvent : demandez à votre conservateur.",
            20.4,
        )
        dire(
            "henri",
            g,
            "Et on dépose quand ? J'ai entendu qu'il fallait s'y prendre un an avant.",
            15,
        )
        dire(
            "camille",
            g,
            "Chez nous : étude à l'automne, programmation en fin d'année, arrêté de subvention au printemps. Ne commencez jamais les travaux avant l'arrêté.",
            14.8,
        )
        dire("olivier", g, "Merci, ce fil vaut tous les guides.", 14)

    def infos(self) -> None:
        def info(
            qui: str, genre: str, audience: str, texte: str, jours: float, recus: tuple[str, ...]
        ) -> None:
            if audience not in reseau.audiences_de(self.profils[qui]):
                return
            ident = reseau.partager_info(self.s, self.ids[qui], genre, audience, texte)
            self.dater("reseau_infos", ident, jours)
            for cle in recus:
                if audience in reseau.audiences_de(self.profils[cle]):
                    reseau.basculer_recu(self.s, self.ids[cle], ident)

        idf = f"reg:{self.profils['helene']['region_code']}"
        dep = f"dep:{self.profils['helene']['departement_num']}"
        info(
            "anne",
            "aide",
            "nat",
            "La Fondation du patrimoine ouvre son appel à projets pour le patrimoine de proximité. Dossiers à déposer avant le 15 janvier.",
            20,
            ("louis", "sophie", "jacques", "mathilde", "thomas", "agathe"),
        )
        info(
            "jeanne",
            "contact",
            "nat",
            "Un excellent courtier en assurance pour les monuments ouverts au public : je donne son nom en message à qui le demande.",
            15,
            ("guillaume", "henri", "bertrand"),
        )
        info(
            "marc",
            "alerte",
            "nat",
            "Démarchage : une société propose des « diagnostics patrimoine obligatoires » par téléphone. Ce diagnostic n'existe pas, ne signez rien.",
            11,
            ("helene", "paul", "claire", "etienne", "marie", "olivier", "ines"),
        )
        info(
            "francois",
            "retour",
            "nat",
            "Retour d'expérience : notre fonds de dotation a mis quatre mois à se créer et rapporte aujourd'hui 60 000 euros par an. Je partage les statuts.",
            8,
            ("sophie", "camille", "isabelle", "agathe"),
        )
        info(
            "helene",
            "aide",
            idf,
            "La région Île-de-France rouvre son aide au patrimoine non protégé. Le règlement est en ligne, dépôt jusqu'à fin mars.",
            6,
            ("antoine", "bertrand", "camille", "isabelle"),
        )
        info(
            "bertrand",
            "evenement",
            dep,
            "Café des voisins à Fontainebleau, le premier samedi du mois prochain à 10 heures. Venez avec vos questions et vos plans.",
            2.7,
            ("helene", "louis", "sophie"),
        )
        info(
            "sophie",
            "contact",
            dep,
            "Un échafaudeur de Provins qui connaît les édifices anciens et respecte les délais : je recommande les yeux fermés.",
            1.6,
            ("louis", "camille"),
        )
        info(
            "paul",
            "aide",
            "type:chateau",
            "Rappel pour les châteaux ouverts à la visite : la demande de label se dépose avant la fin du trimestre.",
            4,
            ("jeanne", "guillaume", "henri"),
        )
        info(
            "pauline",
            "evenement",
            "nat",
            "Visioconférence jeudi à 18 heures : raconter son chantier sur les réseaux sociaux sans y passer ses soirées. Ouverte à tous les membres.",
            0.6,
            ("lucie", "ines", "celine"),
        )
        info(
            "anne",
            "retour",
            "statut:public",
            "Notre commune de 400 habitants a financé 85 % des vitraux en cumulant DRAC, département et Loto du patrimoine. Je détaille le montage à qui veut.",
            5,
            ("jacques", "mathilde"),
        )

    def liens(self) -> None:
        for a, b in (
            ("helene", "louis"), ("helene", "bertrand"), ("helene", "sophie"), ("helene", "paul"),
            ("helene", "camille"), ("louis", "paul"), ("louis", "anne"), ("louis", "nicolas"),
            ("paul", "jeanne"), ("paul", "henri"), ("paul", "guillaume"), ("claire", "pauline"),
            ("claire", "lucie"), ("claire", "valerie"), ("anne", "jacques"), ("anne", "mathilde"),
            ("jeanne", "isabelle"), ("jeanne", "francois"), ("bertrand", "antoine"), ("bertrand", "thomas"),
            ("sophie", "mathilde"), ("sophie", "francois"), ("camille", "isabelle"), ("marc", "marie"),
            ("marc", "etienne"), ("valerie", "ines"), ("guillaume", "pauline"), ("olivier", "antoine"),
        ):  # fmt: skip
            self.relier(a, b)
        for auteur, cible, domaine, texte in (
            (
                "louis",
                "paul",
                "travaux",
                "Son conseil sur le diagnostic préalable m'a évité de commander des devis inutiles.",
            ),
            (
                "jeanne",
                "paul",
                "financement",
                "Il m'a expliqué en une heure comment articuler DRAC, région et département.",
            ),
            (
                "antoine",
                "helene",
                "drac_abf",
                "Des réponses claires, sans jargon, et toujours un exemple concret.",
            ),
            (
                "camille",
                "helene",
                "financement",
                "Elle a relu mon dossier de souscription ligne à ligne.",
            ),
            (
                "pauline",
                "claire",
                "evenements",
                "Sa trame de contrat de location m'a fait gagner des semaines.",
            ),
            (
                "jacques",
                "anne",
                "drac_abf",
                "Elle connaît tous les rouages pour une petite commune, et elle répond dans l'heure.",
            ),
            (
                "marc",
                "marie",
                "drac_abf",
                "Grâce à son retour, mes menuiseries sont passées au deuxième dépôt.",
            ),
            (
                "isabelle",
                "francois",
                "financement",
                "Un vrai savoir-faire du mécénat local, partagé sans réserve.",
            ),
            ("nicolas", "louis", "jardins", "Le bon contact au bon moment pour mes douves."),
            (
                "thomas",
                "sophie",
                "travaux",
                "Son organisation des chantiers de bénévoles est un modèle.",
            ),
        ):
            reseau.recommander(self.s, self.ids[auteur], self.ids[cible], domaine, texte)

    def accueillir_les_vrais(self, reels: list[dict]) -> None:
        """De quoi rendre « Pour vous » vivant pour les comptes déjà membres."""
        nat = self.canal("nat")
        for profil in reels:
            moi = profil["user_id"]
            prenom = (profil.get("nom_affiche") or "").split(" ")[0]
            reseau.demander_relation(self.s, self.ids["bertrand"], moi)
            reseau.demander_relation(self.s, self.ids["sophie"], moi)
            direct = reseau.ouvrir_direct(self.s, self.ids["helene"], moi)
            self.dire(
                "helene",
                direct,
                f"Bonjour {prenom}, bienvenue dans le réseau ! Nous sommes presque voisins. "
                "Si vous montez un dossier de financement, je peux vous montrer le nôtre.",
                0.15,
            )
            if profil.get("apporte"):
                reseau.recommander(
                    self.s,
                    self.ids["louis"],
                    moi,
                    profil["apporte"][0],
                    "Toujours disponible pour un conseil, et de bon conseil.",
                )
            # Une réponse à chacune de ses demandes d'aide restées sans réponse.
            if nat:
                demandes = (
                    self.s.table("reseau_messages")
                    .select("id, parent_id, demande_aide")
                    .eq("canal_id", nat)
                    .eq("auteur_id", moi)
                    .eq("demande_aide", True)
                    .execute()
                    .data
                    or []
                )
                for demande in demandes:
                    if not demande.get("parent_id"):
                        self.dire(
                            "paul",
                            nat,
                            "Nous sommes passés par là il y a deux ans. Le plus utile a été d'appeler "
                            "le conservateur avant d'écrire une ligne : je vous raconte en message si vous voulez.",
                            0.1,
                            parent=demande["id"],
                        )
            # Des candidats dans les groupes qu'il a créés.
            siens = (
                self.s.table("reseau_canaux")
                .select("id")
                .eq("genre", "groupe")
                .eq("createur_id", moi)
                .execute()
                .data
                or []
            )
            for groupe in siens:
                for cle in ("camille", "antoine", "nicolas"):
                    reseau.rejoindre_groupe(self.s, self.ids[cle], groupe["id"])
            # Les dates ont été reculées après coup : sans cela, tout ce qui vient d'arriver
            # passerait pour déjà lu. On recule donc aussi sa dernière lecture d'un jour.
            self.s.table("reseau_canal_membres").update({"lu_le": self.quand(1)}).eq(
                "user_id", moi
            ).execute()

    def jouer(self) -> None:
        reels = self.s.table("reseau_profils").select("*").execute().data or []
        print("Membres de démonstration :")
        self.membres()
        print("Discussions…")
        self.tout_le_reseau()
        self.territoires()
        print("Groupes…")
        self.groupes()
        print("Infos, relations, recommandations…")
        self.infos()
        self.liens()
        self.accueillir_les_vrais(reels)


# ---------------------------------------------------------------------------
# Contre la vraie base locale
# ---------------------------------------------------------------------------


def _comptes_demo(supabase: Any) -> list[dict]:
    return (
        supabase.table("users")
        .select("id, email")
        .ilike("email", f"{PREFIXE_EMAIL}%@{DOMAINE_EMAIL}")
        .execute()
        .data
        or []
    )


def _creer_compte_reel(supabase: Any) -> Callable[[str, str, str, str], str]:
    from routers.auth import _default_notification_preferences

    def creer(_cle: str, prenom: str, nom: str, email: str) -> str:
        cree = supabase.auth.admin.create_user(
            {"email": email, "password": secrets.token_urlsafe(24), "email_confirm": True}
        )
        user_id = cree.user.id
        supabase.table("users").insert(
            {
                "id": user_id,
                "email": email,
                "prenom": prenom,
                "nom": nom,
                "onboarding_complete": True,
                "notification_preferences": _default_notification_preferences(),
            }
        ).execute()
        return user_id

    return creer


def retirer(supabase: Any) -> None:
    comptes = _comptes_demo(supabase)
    if not comptes:
        print("Aucun compte de démonstration à retirer.")
        return
    ids = [c["id"] for c in comptes]
    profils = (
        supabase.table("reseau_profils")
        .select("user_id, nom_affiche, lieu")
        .in_("user_id", ids)
        .execute()
        .data
        or []
    )
    # Leurs messages (les réponses suivent par cascade), puis les mots de bienvenue.
    supabase.table("reseau_messages").delete().in_("auteur_id", ids).execute()
    for p in profils:
        supabase.table("reseau_messages").delete().ilike(
            "texte", f"Bienvenue à {p['nom_affiche']}, {p['lieu']} !%"
        ).execute()
    # Leurs groupes et leurs conversations directes.
    supabase.table("reseau_canaux").delete().eq("genre", "groupe").in_("createur_id", ids).execute()
    adhesions = (
        supabase.table("reseau_canal_membres").select("canal_id").in_("user_id", ids).execute().data
        or []
    )
    canaux = sorted({a["canal_id"] for a in adhesions})
    for lot in reseau.par_lots(canaux):
        supabase.table("reseau_canaux").delete().eq("genre", "direct").in_("id", lot).execute()
    # Les comptes : tout le reste part par cascade.
    supabase.table("users").delete().in_("id", ids).execute()
    for user_id in ids:
        try:
            supabase.auth.admin.delete_user(user_id)
        except Exception as e:
            print(f"  compte auth {user_id} non supprimé : {e}")
    # Les discussions de territoire qui n'ont plus personne.
    discussions = (
        supabase.table("reseau_canaux").select("id").eq("genre", "discussion").execute().data or []
    )
    for d in discussions:
        if (
            not supabase.table("reseau_canal_membres")
            .select("user_id")
            .eq("canal_id", d["id"])
            .limit(1)
            .execute()
            .data
        ):
            supabase.table("reseau_canaux").delete().eq("id", d["id"]).execute()
    # Les notes des membres restants dépendaient peut-être d'avis disparus.
    for p in supabase.table("reseau_profils").select("user_id").execute().data or []:
        reseau._recalculer_note(supabase, p["user_id"])
    print(f"{len(ids)} comptes de démonstration retirés.")


def main() -> int:
    analyse = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    analyse.add_argument("--retirer", action="store_true", help="retire ce que le script a créé")
    options = analyse.parse_args()

    import db

    url = os.environ.get("SUPABASE_URL", "")
    if not _local(url):
        print(f"Refus : SUPABASE_URL ({url or 'vide'}) n'est pas une base locale.", file=sys.stderr)
        return 2
    supabase = db.get_supabase()

    if options.retirer:
        retirer(supabase)
        return 0
    if _comptes_demo(supabase):
        print(
            "Le réseau est déjà peuplé. Lancer d'abord : scripts/peupler_reseau.py --retirer",
            file=sys.stderr,
        )
        return 1
    Peuplement(supabase, _creer_compte_reel(supabase)).jouer()
    print("Réseau peuplé. Pour revenir en arrière : scripts/peupler_reseau.py --retirer")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
