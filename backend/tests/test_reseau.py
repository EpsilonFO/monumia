"""Monumia Réseau : les règles que `services/reseau.py` tient.

Exercé contre une base en mémoire (`base_en_memoire.py`) : ces tests disent que
la logique se tient, pas que la migration est juste.
"""

import re
from pathlib import Path
from typing import get_args

import pytest
from fastapi import HTTPException

from routers import reseau as routes
from services import reseau, roles
from tests.base_en_memoire import BaseEnMemoire

RACINE = Path(__file__).resolve().parents[2]
MIGRATION = RACINE / "supabase" / "migrations" / "20261205131905_reseau_entraide.sql"
MIGRATION_ROLES = RACINE / "supabase" / "migrations" / "20261205142613_reseau_roles_de_groupe.sql"
MIGRATION_LIEUX = (
    RACINE / "supabase" / "migrations" / "20261205150308_reseau_photos_lieux_sans_parrainage.sql"
)
FRONT = RACINE / "frontend" / "src" / "lib" / "reseau.ts"

COMMUNES = [
    {
        "code_insee": "43157",
        "nom_commune": "Le Puy-en-Velay",
        "departement": "Haute-Loire",
        "departement_num": "43",
        "region": "Auvergne-Rhône-Alpes",
        "region_code": "84",
    },
    {
        "code_insee": "63113",
        "nom_commune": "Clermont-Ferrand",
        "departement": "Puy-de-Dôme",
        "departement_num": "63",
        "region": "Auvergne-Rhône-Alpes",
        "region_code": "84",
    },
    {
        "code_insee": "29232",
        "nom_commune": "Quimper",
        "departement": "Finistère",
        "departement_num": "29",
        "region": "Bretagne",
        "region_code": "53",
    },
]
POINTS = {"43157": (45.04, 3.88), "63113": (45.78, 3.08), "29232": (47.99, -4.10)}


@pytest.fixture
def base(monkeypatch: pytest.MonkeyPatch) -> BaseEnMemoire:
    monkeypatch.setattr(reseau, "geocoder", lambda code: POINTS.get(code))
    monkeypatch.setattr(roles, "est_admin", lambda _supabase, _user: False)
    # Les liens signés sont gardés un jour par le module : chaque test repart à vide.
    monkeypatch.setattr(reseau, "_liens", {})
    return BaseEnMemoire(
        {
            "communes": COMMUNES,
            "users": [
                {"id": u, "prenom": u.capitalize(), "nom": "Martin", "email": f"{u}@exemple.fr"}
                for u in ("paul", "helene", "louis", "claire")
            ],
        }
    )


def entrer(base: BaseEnMemoire, user: str, **surcharge) -> dict:
    saisie = {
        "nom": f"{user.capitalize()} M.",
        "lieu": f"Château de {user}",
        "code_insee": "43157",
        "genre_lieu": "chateau",
        "cherche": ["financement"],
        "apporte": ["travaux"],
        **surcharge,
    }
    return reseau.enregistrer_profil(base, user, saisie)  # type: ignore[arg-type]


def canal(base: BaseEnMemoire, cle: str) -> str:
    return next(c["id"] for c in base.tables["reseau_canaux"] if c.get("cle") == cle)


def refus(appel) -> HTTPException:
    with pytest.raises(HTTPException) as capture:
        appel()
    return capture.value


# ---------------------------------------------------------------------------
# Entrer
# ---------------------------------------------------------------------------


def test_hors_du_reseau_rien_ne_se_lit(base):
    for appel in (
        lambda: reseau.resume(base, "paul"),
        lambda: reseau.infos(base, "paul"),
        lambda: reseau.pour_vous(base, "paul"),
        lambda: reseau.groupes(base, "paul"),
    ):
        erreur = refus(appel)
        assert erreur.status_code == 403
        assert erreur.detail["code"] == "hors_reseau"  # type: ignore[index]


def test_entrer_cree_les_discussions_et_accueille(base):
    profil = entrer(base, "paul")
    assert profil["commune"] == "Le Puy-en-Velay"
    assert (profil["latitude"], profil["longitude"]) == POINTS["43157"]
    assert reseau.audiences_de(profil) == ["nat", "reg:84", "dep:43", "type:chateau"]

    vu = reseau.resume(base, "paul")
    assert sorted(c["cle"] for c in vu["canaux"]) == ["dep:43", "nat", "reg:84", "type:chateau"]
    accueil = reseau.lire_canal(base, "paul", canal(base, "nat"))
    assert [m["auteurId"] for m in accueil["messages"]] == [None]
    assert "Paul M." in accueil["messages"][0]["texte"]


def test_deux_membres_partagent_les_memes_discussions(base):
    entrer(base, "paul")
    entrer(base, "helene", code_insee="63113", statut="public")
    cles = [c["cle"] for c in base.tables["reseau_canaux"]]
    assert sorted(cles) == ["dep:43", "dep:63", "nat", "reg:84", "statut:public", "type:chateau"]
    nat = next(c for c in reseau.resume(base, "paul")["canaux"] if c["cle"] == "nat")
    assert nat["nbMembres"] == 2


def test_reenregistrer_n_accueille_pas_deux_fois(base):
    entrer(base, "paul")
    entrer(base, "paul", bio="Nous restaurons la toiture.")
    assert len(base.tables["reseau_messages"]) == 1
    assert len(base.tables["reseau_profils"]) == 1
    assert base.tables["reseau_profils"][0]["bio"] == "Nous restaurons la toiture."


def test_un_sujet_cherche_est_exige_mais_on_peut_ne_rien_apporter(base):
    assert refus(lambda: entrer(base, "paul", cherche=[])).status_code == 422
    assert refus(lambda: entrer(base, "paul", apporte=["inconnu"])).status_code == 422
    # On entre aussi en débutant : rien à apporter pour l'instant.
    assert entrer(base, "paul", apporte=[])["apporte"] == []
    assert "Peut aider" not in base.tables["reseau_messages"][0]["texte"]


def test_un_monument_qui_n_est_pas_le_mien_est_ignore(base):
    base.tables["monuments"] = [{"id": "m1", "user_id": "helene", "code_insee": "29232"}]
    profil = entrer(base, "paul", monument_id="m1")
    assert profil["monument_id"] is None
    assert profil["commune"] == "Le Puy-en-Velay"


def test_le_site_refuse_un_schema_dangereux(base):
    assert refus(lambda: entrer(base, "paul", site="javascript:alert(1)")).status_code == 422
    assert entrer(base, "paul", site="chateau.fr")["site"] == "chateau.fr"


def test_le_parcours_ne_rapporte_qu_une_fois(base):
    entrer(base, "paul", parcours_fait=True)
    entrer(base, "paul", parcours_fait=True)
    assert base.tables["reseau_profils"][0]["points"] == reseau.BAREME["parcours"]


# ---------------------------------------------------------------------------
# Écrire, lire, non-lus
# ---------------------------------------------------------------------------


def test_non_lus_puis_lecture(base):
    entrer(base, "paul")
    entrer(base, "helene")
    nat = canal(base, "nat")
    reseau.lire_canal(base, "paul", nat)
    reseau.poster(base, "helene", nat, "Bonjour à tous")

    def non_lus(user: str) -> int:
        return next(c["nonLus"] for c in reseau.resume(base, user)["canaux"] if c["id"] == nat)

    assert non_lus("paul") == 1
    assert non_lus("helene") == 0  # son propre message, et elle vient d'écrire
    reseau.lire_canal(base, "paul", nat)
    assert non_lus("paul") == 0


def test_un_fil_n_a_qu_un_niveau(base):
    entrer(base, "paul")
    entrer(base, "helene")
    nat, dep = canal(base, "nat"), canal(base, "dep:43")
    premier = reseau.poster(base, "paul", nat, "Question")["message"]
    reponse = reseau.poster(base, "helene", nat, "Réponse", parent_id=premier["id"])["message"]
    assert (
        refus(
            lambda: reseau.poster(base, "paul", nat, "Sous-réponse", parent_id=reponse["id"])
        ).status_code
        == 404
    )
    assert (
        refus(
            lambda: reseau.poster(base, "paul", dep, "Ailleurs", parent_id=premier["id"])
        ).status_code
        == 404
    )
    fil = reseau.lire_canal(base, "paul", nat)["messages"][-1]
    assert [r["texte"] for r in fil["reponses"]] == ["Réponse"]


def test_demande_d_aide_previent_qui_connait_le_sujet(base):
    entrer(base, "paul", cherche=["jardins"])
    entrer(base, "helene", apporte=["jardins"], code_insee="63113")
    entrer(base, "louis", apporte=["jardins"], code_insee="29232")
    entrer(base, "claire", apporte=["communication"])
    rendu = reseau.poster(
        base, "paul", canal(base, "nat"), "Qui connaît un jardinier ?", demande_aide=True
    )
    # Les deux qui apportent le sujet, la plus proche d'abord ; Claire non.
    assert rendu["message"]["prevenus"] == ["helene", "louis"]
    assert rendu["gains"] == ["demande"]
    assert reseau.pour_vous(base, "helene")["besoinDeVous"][0]["auteurId"] == "paul"


def test_aider_puis_etre_remercie(base):
    entrer(base, "paul", cherche=["jardins"])
    entrer(base, "helene", apporte=["jardins"])
    nat = canal(base, "nat")
    demande = reseau.poster(base, "paul", nat, "Un jardinier ?", demande_aide=True)["message"]

    premiere = reseau.poster(base, "helene", nat, "Oui !", parent_id=demande["id"])
    assert premiere["gains"] == ["aide"]
    seconde = reseau.poster(base, "helene", nat, "Je vous écris.", parent_id=demande["id"])
    assert seconde["gains"] == []  # une demande ne rapporte qu'une fois par aidant
    assert reseau.pour_vous(base, "helene")["besoinDeVous"] == []

    a_remercier = reseau.pour_vous(base, "paul")["aRemercier"]
    assert [a["auteurId"] for a in a_remercier] == ["helene"]
    reseau.remercier(base, "paul", premiere["message"]["id"], 5)
    reseau.remercier(base, "paul", premiere["message"]["id"], 4)  # se corrige, ne s'ajoute pas

    helene = reseau.carte(reseau.profil_de(base, "helene"))  # type: ignore[arg-type]
    assert (helene["noteMoyenne"], helene["noteNombre"]) == (4.0, 1)
    assert helene["points"] == reseau.BAREME["aide"]
    paul = reseau.profil_de(base, "paul")
    assert paul and paul["points"] == reseau.BAREME["demande"] + reseau.BAREME["merci"]


def test_on_ne_remercie_que_dans_son_propre_fil(base):
    entrer(base, "paul")
    entrer(base, "helene")
    entrer(base, "louis")
    nat = canal(base, "nat")
    demande = reseau.poster(base, "paul", nat, "Aide ?", demande_aide=True)["message"]
    reponse = reseau.poster(base, "helene", nat, "Voilà", parent_id=demande["id"])["message"]
    assert refus(lambda: reseau.remercier(base, "louis", reponse["id"], 5)).status_code == 409
    assert refus(lambda: reseau.remercier(base, "helene", reponse["id"], 5)).status_code == 409


def test_reactions(base):
    entrer(base, "paul")
    nat = canal(base, "nat")
    message = reseau.poster(base, "paul", nat, "Bonjour")["message"]
    assert reseau.reagir(base, "paul", message["id"], "👍") is True
    assert reseau.lire_canal(base, "paul", nat)["messages"][-1]["reactions"] == {"👍": ["paul"]}
    assert reseau.reagir(base, "paul", message["id"], "👍") is False
    assert refus(lambda: reseau.reagir(base, "paul", message["id"], "💩")).status_code == 422


def test_seul_l_auteur_supprime_son_message(base):
    entrer(base, "paul")
    entrer(base, "helene")
    nat = canal(base, "nat")
    message = reseau.poster(base, "paul", nat, "À retirer")["message"]
    reseau.poster(base, "helene", nat, "Réponse", parent_id=message["id"])
    assert refus(lambda: reseau.supprimer_message(base, "helene", message["id"])).status_code == 403
    reseau.supprimer_message(base, "paul", message["id"])
    assert [m["texte"] for m in base.tables["reseau_messages"] if m["auteur_id"]] == []


def test_recherche_dans_mes_canaux_seulement(base):
    entrer(base, "paul")
    entrer(base, "helene", code_insee="29232")
    reseau.poster(base, "helene", canal(base, "dep:29"), "Un couvreur à 100% fiable")
    reseau.poster(base, "helene", canal(base, "nat"), "Un couvreur pour les lauzes")
    assert [m["texte"] for m in reseau.rechercher(base, "paul", "COUVREUR")] == [
        "Un couvreur pour les lauzes"
    ]
    # `%` est un caractère comme un autre, pas un joker.
    assert reseau.rechercher(base, "paul", "100%") == []
    assert len(reseau.rechercher(base, "helene", "100%")) == 1


# ---------------------------------------------------------------------------
# Groupes et messages directs
# ---------------------------------------------------------------------------


def test_groupe_prive_sur_demande(base):
    entrer(base, "paul")
    entrer(base, "helene")
    groupe = reseau.creer_groupe(base, "paul", "Lauzes du Velay", "Couvreurs et devis", True)
    assert reseau.rejoindre_groupe(base, "helene", groupe["id"]) == "demande"
    # Tant que la demande court, le groupe se comporte comme s'il n'existait pas.
    assert refus(lambda: reseau.lire_canal(base, "helene", groupe["id"])).status_code == 404
    assert refus(lambda: reseau.poster(base, "helene", groupe["id"], "Coucou")).status_code == 404
    assert reseau.resume(base, "paul")["demandesAdhesion"] == 1
    assert reseau.pour_vous(base, "paul")["adhesions"][0]["userId"] == "helene"
    assert reseau.lire_canal(base, "paul", groupe["id"])["demandes"] == ["helene"]

    # Seul un administrateur tranche.
    assert (
        refus(
            lambda: reseau.trancher_adhesion(base, "helene", groupe["id"], "helene", True)
        ).status_code
        == 404
    )
    reseau.trancher_adhesion(base, "paul", groupe["id"], "helene", True)
    assert reseau.lire_canal(base, "helene", groupe["id"])["canal"]["nbMembres"] == 2


def test_groupe_public_se_rejoint_et_se_quitte(base):
    entrer(base, "paul")
    entrer(base, "helene")
    groupe = reseau.creer_groupe(base, "paul", "Jardins", "Potagers anciens", False)
    assert reseau.rejoindre_groupe(base, "helene", groupe["id"]) == "membre"
    vus = {g["id"]: g for g in reseau.groupes(base, "helene")}
    assert (vus[groupe["id"]]["monEtat"], vus[groupe["id"]]["nbMembres"]) == ("membre", 2)
    reseau.quitter_canal(base, "helene", groupe["id"])
    assert refus(lambda: reseau.lire_canal(base, "helene", groupe["id"])).status_code == 404
    # Une discussion ne se quitte pas.
    assert (
        refus(lambda: reseau.quitter_canal(base, "helene", canal(base, "nat"))).status_code == 409
    )


def _adhesion(base, groupe_id: str, user: str) -> dict | None:
    return next(
        (
            a
            for a in base.tables["reseau_canal_membres"]
            if a["canal_id"] == groupe_id and a["user_id"] == user
        ),
        None,
    )


def test_le_createur_administre_et_les_droits_suivent_le_role(base):
    for u in ("paul", "helene", "louis", "claire"):
        entrer(base, u)
    groupe = reseau.creer_groupe(base, "paul", "Lauzes", "Couvreurs", True)["id"]
    ouvert = reseau.lire_canal(base, "paul", groupe)
    assert (ouvert["admins"], ouvert["canal"]["monRole"]) == (["paul"], "admin")

    # Dans un groupe privé, seul un administrateur invite.
    assert reseau.inviter_au_groupe(base, "paul", groupe, "helene") == "invite"
    assert reseau.rejoindre_groupe(base, "helene", groupe) == "membre"
    assert reseau.lire_canal(base, "helene", groupe)["canal"]["monRole"] == "membre"
    assert (
        refus(lambda: reseau.inviter_au_groupe(base, "helene", groupe, "louis")).status_code == 403
    )
    # Ni trancher, ni retirer, ni nommer sans le rôle.
    reseau.rejoindre_groupe(base, "louis", groupe)
    for geste in (
        lambda: reseau.trancher_adhesion(base, "helene", groupe, "louis", True),
        lambda: reseau.retirer_du_groupe(base, "helene", groupe, "paul"),
        lambda: reseau.regler_role_groupe(base, "helene", groupe, "helene", "admin"),
    ):
        assert refus(geste).status_code == 403
    assert reseau.lire_canal(base, "helene", groupe)["demandes"] == []

    # Nommée administratrice, Hélène voit les demandes et les tranche.
    reseau.regler_role_groupe(base, "paul", groupe, "helene", "admin")
    assert reseau.resume(base, "helene")["demandesAdhesion"] == 1
    assert reseau.pour_vous(base, "helene")["adhesions"][0]["userId"] == "louis"
    # L'invitation d'un administrateur vaut accord à qui avait demandé l'entrée.
    assert reseau.inviter_au_groupe(base, "helene", groupe, "louis") == "membre"
    assert sorted(reseau.lire_canal(base, "paul", groupe)["membres"]) == ["helene", "louis", "paul"]

    # Un administrateur retire un message qui n'est pas le sien, un membre non.
    message = reseau.poster(base, "paul", groupe, "Bonjour")["message"]["id"]
    assert refus(lambda: reseau.supprimer_message(base, "louis", message)).status_code == 403
    reseau.supprimer_message(base, "helene", message)

    # Retirer un membre, et on ne se retire pas soi-même par ce chemin.
    reseau.retirer_du_groupe(base, "helene", groupe, "louis")
    assert refus(lambda: reseau.lire_canal(base, "louis", groupe)).status_code == 404
    assert (
        refus(lambda: reseau.retirer_du_groupe(base, "helene", groupe, "helene")).status_code == 409
    )


def test_un_groupe_garde_toujours_un_administrateur(base):
    for u in ("paul", "helene", "louis", "claire"):
        entrer(base, u)
    groupe = reseau.creer_groupe(base, "paul", "Lauzes", "Couvreurs", True)["id"]
    # Le seul administrateur ne se retire pas le rôle.
    assert (
        refus(lambda: reseau.regler_role_groupe(base, "paul", groupe, "paul", "membre")).status_code
        == 409
    )
    for u in ("helene", "louis"):
        reseau.inviter_au_groupe(base, "paul", groupe, u)
        reseau.rejoindre_groupe(base, u, groupe)

    # Le créateur part : le plus ancien membre reprend le groupe.
    reseau.quitter_canal(base, "paul", groupe)
    assert reseau.lire_canal(base, "helene", groupe)["admins"] == ["helene"]
    assert _adhesion(base, groupe, "louis")["role"] == "membre"

    # Vidé de ses membres, il revient à la demande d'entrée en attente.
    reseau.quitter_canal(base, "louis", groupe)
    assert reseau.rejoindre_groupe(base, "claire", groupe) == "demande"
    reseau.quitter_canal(base, "helene", groupe)
    assert reseau.lire_canal(base, "claire", groupe)["admins"] == ["claire"]

    # Tout à fait vide, même privé, le premier qui entre le reprend.
    reseau.quitter_canal(base, "claire", groupe)
    assert reseau.rejoindre_groupe(base, "paul", groupe) == "membre"
    assert reseau.lire_canal(base, "paul", groupe)["canal"]["monRole"] == "admin"


def test_une_invitation_s_accepte_ou_se_decline(base):
    for u in ("paul", "helene", "louis"):
        entrer(base, u)
    groupe = reseau.creer_groupe(base, "paul", "Jardins", "Potagers anciens", False)["id"]
    reseau.rejoindre_groupe(base, "helene", groupe)
    # Dans un groupe public, tout membre invite.
    assert reseau.inviter_au_groupe(base, "helene", groupe, "louis") == "invite"
    assert reseau.inviter_au_groupe(base, "paul", groupe, "louis") == "invite"
    assert (
        refus(lambda: reseau.inviter_au_groupe(base, "helene", groupe, "inconnu")).status_code
        == 404
    )

    # L'invité n'est pas encore membre, mais le sait.
    assert refus(lambda: reseau.lire_canal(base, "louis", groupe)).status_code == 404
    assert reseau.resume(base, "louis")["invitationsGroupe"] == 1
    invitation = reseau.pour_vous(base, "louis")["invitations"][0]
    assert (invitation["canalId"], invitation["parId"], invitation["nbMembres"]) == (
        groupe,
        "helene",
        2,
    )
    assert reseau.lire_canal(base, "paul", groupe)["invites"] == ["louis"]
    assert {g["id"]: g["monEtat"] for g in reseau.groupes(base, "louis")}[groupe] == "invite"

    # Décliner, c'est retirer la ligne ; accepter, c'est entrer.
    reseau.quitter_canal(base, "louis", groupe)
    assert reseau.pour_vous(base, "louis")["invitations"] == []
    reseau.inviter_au_groupe(base, "helene", groupe, "louis")
    assert reseau.rejoindre_groupe(base, "louis", groupe) == "membre"
    assert _adhesion(base, groupe, "louis")["invite_par"] is None
    # Un administrateur annule une invitation comme il retire un membre.
    reseau.quitter_canal(base, "louis", groupe)
    reseau.inviter_au_groupe(base, "paul", groupe, "louis")
    reseau.retirer_du_groupe(base, "paul", groupe, "louis")
    assert reseau.lire_canal(base, "paul", groupe)["invites"] == []


def test_un_canal_en_silencieux_ne_sollicite_plus(base):
    entrer(base, "paul", cherche=["jardins"])
    entrer(base, "helene", apporte=["jardins"])
    nat = canal(base, "nat")
    assert reseau.poster(base, "paul", nat, "Un conseil ?", demande_aide=True)["message"][
        "prevenus"
    ] == ["helene"]

    reseau.regler_silencieux(base, "helene", nat, True)
    vus = {c["id"]: c for c in reseau.resume(base, "helene")["canaux"]}
    assert vus[nat]["silencieux"] is True
    assert reseau.lire_canal(base, "helene", nat)["canal"]["silencieux"] is True
    assert (
        reseau.poster(base, "paul", nat, "Un autre ?", demande_aide=True)["message"]["prevenus"]
        == []
    )
    reseau.regler_silencieux(base, "helene", nat, False)
    assert {c["id"]: c for c in reseau.resume(base, "helene")["canaux"]}[nat]["silencieux"] is False
    # On ne règle que ses propres canaux.
    groupe = reseau.creer_groupe(base, "paul", "Entre nous", "Privé", True)["id"]
    assert refus(lambda: reseau.regler_silencieux(base, "helene", groupe, True)).status_code == 404


def test_message_direct_une_conversation_par_paire(base):
    entrer(base, "paul", cherche=["jardins"])
    entrer(base, "helene", apporte=["jardins"])
    entrer(base, "louis")
    aller = reseau.ouvrir_direct(base, "paul", "helene", accepte=True)
    assert reseau.ouvrir_direct(base, "helene", "paul") == aller
    reseau.poster(base, "paul", aller, "Bonjour Hélène")
    vue = next(c for c in reseau.resume(base, "helene")["canaux"] if c["id"] == aller)
    assert (vue["genre"], vue["autreId"], vue["nonLus"]) == ("direct", "paul", 1)
    assert refus(lambda: reseau.lire_canal(base, "louis", aller)).status_code == 404
    # Accepter une aide ne rapporte que si l'autre apporte ce que je cherche.
    reseau.ouvrir_direct(base, "paul", "louis", accepte=True)
    paul = reseau.profil_de(base, "paul")
    assert paul and paul["points"] == reseau.BAREME["aide_acceptee"]
    assert refus(lambda: reseau.ouvrir_direct(base, "paul", "claire")).status_code == 404
    # Pas de demande d'aide en message direct.
    rendu = reseau.poster(base, "paul", aller, "Un conseil ?", demande_aide=True)
    assert rendu["message"]["demandeAide"] is False


# ---------------------------------------------------------------------------
# Infos, relations, recommandations
# ---------------------------------------------------------------------------


def test_une_info_ne_part_que_vers_un_perimetre_a_soi(base):
    entrer(base, "paul")
    entrer(base, "helene", code_insee="29232")
    assert (
        refus(
            lambda: reseau.partager_info(base, "paul", "aide", "dep:29", "Appel à projets")
        ).status_code
        == 422
    )
    info = reseau.partager_info(base, "paul", "aide", "dep:43", "Appel à projets du département")
    assert [i["id"] for i in reseau.infos(base, "paul")] == [info]
    assert reseau.infos(base, "helene") == []
    assert refus(lambda: reseau.basculer_recu(base, "helene", info)).status_code == 404

    nationale = reseau.partager_info(base, "paul", "alerte", "nat", "Méfiez-vous des démarcheurs")
    assert reseau.resume(base, "helene")["infosARecevoir"] == 1
    assert reseau.basculer_recu(base, "helene", nationale) is True
    assert reseau.resume(base, "helene")["infosARecevoir"] == 0
    assert reseau.infos(base, "paul")[0]["recus"] == ["helene"]
    assert reseau.basculer_recu(base, "helene", nationale) is False


def test_relations(base):
    entrer(base, "paul")
    entrer(base, "helene")
    entrer(base, "louis")
    assert reseau.demander_relation(base, "paul", "helene") == "demande_envoyee"
    assert reseau.demander_relation(base, "paul", "helene") == "demande_envoyee"
    assert reseau.pour_vous(base, "helene")["demandesRelation"] == ["paul"]
    # Demander en retour vaut acceptation.
    assert reseau.demander_relation(base, "helene", "paul") == "acceptee"
    assert len(base.tables["reseau_relations"]) == 1
    assert reseau.profil_complet(base, "louis", "paul")["relations"] == ["helene"]

    reseau.demander_relation(base, "louis", "helene")
    reseau.accepter_relation(base, "helene", "louis")
    vu = reseau.profil_complet(base, "louis", "paul")
    assert (vu["maRelation"], vu["relationsCommunes"]) == ("aucune", ["helene"])
    reseau.retirer_relation(base, "helene", "paul")
    assert reseau.profil_complet(base, "louis", "paul")["relations"] == []
    assert refus(lambda: reseau.demander_relation(base, "paul", "paul")).status_code == 404


def test_une_recommandation_par_sujet(base):
    entrer(base, "paul")
    entrer(base, "helene")
    reseau.recommander(base, "paul", "helene", "travaux", "Ses devis m'ont aidé.")
    reseau.recommander(base, "paul", "helene", "travaux", "Ses devis m'ont beaucoup aidé.")
    recos = reseau.profil_complet(base, "paul", "helene")["recommandations"]
    assert [r["texte"] for r in recos] == ["Ses devis m'ont beaucoup aidé."]
    assert (
        refus(lambda: reseau.recommander(base, "paul", "paul", "travaux", "Moi")).status_code == 404
    )


def test_le_profil_ne_montre_que_l_activite_des_canaux_partages(base):
    entrer(base, "paul")
    entrer(base, "helene")
    entrer(base, "louis", code_insee="29232")
    prive = reseau.creer_groupe(base, "paul", "Entre nous", "Privé", True)
    reseau.rejoindre_groupe(base, "helene", prive["id"])
    reseau.trancher_adhesion(base, "paul", prive["id"], "helene", True)
    reseau.poster(base, "helene", prive["id"], "Confidentiel")
    reseau.poster(base, "helene", canal(base, "nat"), "Public", demande_aide=True)

    vu_par_louis = reseau.profil_complet(base, "louis", "helene")
    assert [a["texte"] for a in vu_par_louis["activite"]] == ["Public"]
    assert prive["id"] not in [g["id"] for g in vu_par_louis["groupes"]]
    assert "ose_demander" in vu_par_louis["badges"]
    vu_par_paul = reseau.profil_complet(base, "paul", "helene")
    assert "Confidentiel" in [a["texte"] for a in vu_par_paul["activite"]]


# ---------------------------------------------------------------------------
# Plusieurs lieux, parcours repris des projets, photos, pastille de l'onglet
# ---------------------------------------------------------------------------


def test_aucun_est_une_reponse_qui_ne_se_cumule_pas(base):
    profil = entrer(base, "paul", travaux=["aucun"], aides=["aucune", "drac"])
    assert profil["travaux"] == ["aucun"]
    assert profil["aides"] == ["drac"]
    assert refus(lambda: entrer(base, "paul", travaux=["rien"])).status_code == 422


MONUMENTS = [
    {
        "id": "m1",
        "user_id": "paul",
        "nom": "Château",
        "code_insee": "43157",
        "type_edifice": ["chateau"],
        "protection": "classe",
        "proprietaire": ["prive_personne_physique"],
        "siecle_construction": "XVe siècle",
        "created_at": "2026-01-01T00:00:00+00:00",
    },
    {
        "id": "m2",
        "user_id": "paul",
        "nom": "Manoir de Kerlaz",
        "code_insee": "29232",
        "type_edifice": ["manoir_demeure"],
        "protection": "inscrit",
        "proprietaire": ["prive_personne_physique"],
        "siecle_construction": "",
        "created_at": "2026-02-01T00:00:00+00:00",
    },
    {"id": "m3", "user_id": "helene", "nom": "Chapelle", "code_insee": "63113"},
]


def test_plusieurs_lieux_ouvrent_les_discussions_de_chacun(base):
    base.tables["monuments"] = MONUMENTS
    profil = entrer(
        base,
        "paul",
        lieu="Château de Polignac",
        monument_id="m1",
        autres_lieux=[
            {"monument_id": "m2", "lieu": "Manoir de Kerlaz"},
            {"monument_id": "m2", "lieu": "Deux fois le même"},
            {"monument_id": "m1", "lieu": "Le principal, redit"},
            {"monument_id": "m3", "lieu": "Pas à moi"},
        ],
    )
    assert [a["lieu"] for a in profil["autres_lieux"]] == ["Manoir de Kerlaz"]
    autre = profil["autres_lieux"][0]
    assert (
        autre["commune"],
        autre["departement_num"],
        autre["genre_lieu"],
        autre["protection"],
    ) == (
        "Quimper",
        "29",
        "manoir",
        "inscrit",
    )
    # Le principal garde la carte, les deux lieux ouvrent leurs discussions.
    assert profil["commune"] == "Le Puy-en-Velay"
    assert reseau.audiences_de(profil) == [
        "nat", "reg:84", "dep:43", "type:chateau", "reg:53", "dep:29", "type:manoir",
    ]  # fmt: skip
    noms = {c["cle"]: c["nom"] for c in base.tables["reseau_canaux"]}
    assert (noms["dep:29"], noms["reg:53"], noms["dep:43"]) == (
        "Finistère",
        "Bretagne",
        "Haute-Loire",
    )
    assert {c["cle"] for c in reseau.resume(base, "paul")["canaux"]} == set(noms)
    assert base.tables["reseau_messages"][0]["texte"].startswith(
        "Bienvenue à Paul M., Château de Polignac et Manoir de Kerlaz !"
    )

    # Tout le réseau voit les lieux, moi seul vois de quels monuments ils viennent.
    vue = reseau.carte(profil)["autresLieux"][0]
    assert vue["lieu"] == "Manoir de Kerlaz" and "monumentId" not in vue
    assert reseau.ma_carte(base, profil)["autresLieux"][0]["monumentId"] == "m2"

    # Retirer un lieu le retire de la carte, pas de ses discussions.
    entrer(base, "paul", lieu="Château de Polignac", monument_id="m1")
    assert base.tables["reseau_profils"][0]["autres_lieux"] == []
    assert "dep:29" in {c["cle"] for c in reseau.resume(base, "paul")["canaux"]}


def test_le_parcours_est_repris_des_projets(base):
    base.tables["monuments"] = MONUMENTS
    base.tables["projets"] = [
        {
            "monument_id": "m1",
            "titre": None,
            "travaux_envisages": ["couverture", "charpente", "etude_prealable"],
            "questionnaire": {
                "_raisons": ["restauration_travaux"],
                "etat_travaux": "acheves",
                "ouverture_public": ["jep_evenements"],
                "aide_etat_obtenue": "oui",
            },
            "cloture_at": None,
            "created_at": "2026-03-01T00:00:00+00:00",
        },
        {
            "monument_id": "m1",
            "titre": None,
            "travaux_envisages": ["facade", "chauffage"],
            "questionnaire": {"etat_travaux": "non_commences", "ouverture_public": ["six_mois"]},
            "cloture_at": None,
            "created_at": "2026-06-01T00:00:00+00:00",
        },
    ]
    base.tables["aide_suivis"] = [
        {"monument_id": "m1", "aide_id": "loto-patrimoine", "statut": "accorde"},
        {"monument_id": "m1", "aide_id": "une-aide-regionale", "statut": "depose"},
        {
            "monument_id": "m1",
            "aide_id": "11111111-2222-3333-4444-555555555555",
            "statut": "accorde",
        },
    ]
    base.tables["aides_v3"] = [
        {"id": "a1", "slug": "loto-patrimoine", "categorie": "fondation", "organisme": "FdP"},
        {"id": "a2", "slug": "une-aide-regionale", "categorie": "region", "organisme": "Région"},
        {
            "id": "11111111-2222-3333-4444-555555555555",
            "slug": None,
            "categorie": "departement",
            "organisme": "Département",
        },
    ]
    lieux = {lieu["monumentId"]: lieu for lieu in reseau.lieux_proposes(base, "paul")}
    assert lieux["m1"]["parcours"] == {
        # La dernière réponse l'emporte : « six mois par an » après « ponctuellement ».
        "ouverture": "saison",
        # Le chantier achevé seulement, et pas l'étude préalable.
        "travaux": ["toiture", "charpente"],
        # Les suivis accordés et le fait du questionnaire, pas la demande déposée.
        "aides": ["drac", "departement", "loto_patrimoine"],
        "prochainChantier": "Façade, chauffage",
    }
    assert (lieux["m1"]["epoque"], lieux["m1"]["statut"]) == ("XVe siècle", "prive")
    # Sans projet, rien n'est déduit : les questions resteront posées.
    assert lieux["m2"]["parcours"] == {
        "ouverture": None,
        "travaux": [],
        "aides": [],
        "prochainChantier": "",
    }
    assert "m3" not in lieux


def test_ce_que_disent_l_ouverture_et_le_catalogue():
    assert reseau.ouverture_depuis(["visite_reguliere", "six_mois"]) == "oui"
    assert reseau.ouverture_depuis(["jep_evenements", "apres_travaux"]) == "ponctuel"
    assert reseau.ouverture_depuis(["engagement_convention"]) == "projet"
    assert reseau.ouverture_depuis(["aucune"]) == "non"
    assert reseau.ouverture_depuis(["ne_sait_pas"]) is None
    assert reseau.ouverture_depuis(None) is None
    assert reseau.famille_aide({"categorie": "etat_drac"}) == "drac"
    assert (
        reseau.famille_aide({"categorie": "fondation", "organisme": "Fondation du patrimoine"})
        == "fondation_patrimoine"
    )
    assert reseau.famille_aide({"categorie": "fondation", "organisme": "Autre"}) == "mecenat"
    assert reseau.famille_aide({"categorie": "europe"}) is None
    # Un projet clôturé compte comme fait, même sans réponse sur l'état des travaux.
    clos = {"travaux_envisages": ["vitraux"], "questionnaire": None, "cloture_at": "2026-05-01"}
    assert reseau.parcours_depuis([clos], [])["travaux"] == ["menuiseries"]
    assert reseau.parcours_depuis([clos], [])["prochainChantier"] == ""
    assert (
        reseau.parcours_depuis([{"titre": " La grande salle ", "travaux_envisages": []}], [])[
            "prochainChantier"
        ]
        == "La grande salle"
    )


def test_photo_et_banniere(base):
    entrer(base, "paul")
    entrer(base, "helene")
    assert reseau.cartes(base, base.tables["reseau_profils"])[0]["photoUrl"] is None

    profil = reseau.regler_image(base, "paul", "photo", "paul/1.jpg")
    assert profil["photo"] == "paul/1.jpg"
    vue = reseau.ma_carte(base, profil)
    assert vue["photoUrl"] == "https://stockage.test/paul/1.jpg?signe"
    assert vue["banniereUrl"] is None
    # L'annuaire relu ne refait pas signer une photo déjà signée.
    reseau.cartes(base, base.tables["reseau_profils"])
    assert base.storage.signes == ["paul/1.jpg"]

    # Remplacer efface l'ancien fichier, retirer aussi.
    reseau.regler_image(base, "paul", "photo", "paul/2.png")
    reseau.regler_image(base, "paul", "banniere", "paul/b.webp")
    assert base.storage.effaces == ["paul/1.jpg"]
    assert reseau.regler_image(base, "paul", "photo", None)["photo"] is None
    assert base.storage.effaces == ["paul/1.jpg", "paul/2.png"]
    assert base.tables["reseau_profils"][0]["banniere"] == "paul/b.webp"

    # Jamais le fichier d'un autre compte, ni autre chose qu'une image.
    assert (
        refus(lambda: reseau.regler_image(base, "paul", "photo", "helene/1.jpg")).status_code == 403
    )
    assert (
        refus(lambda: reseau.regler_image(base, "paul", "photo", "paul/../x.jpg")).status_code
        == 400
    )
    assert (
        refus(
            lambda: reseau.regler_image(base, "paul", "photo", "https://x/paul/1.jpg")
        ).status_code
        == 400
    )
    assert (
        refus(lambda: reseau.regler_image(base, "paul", "photo", "paul/1.svg")).status_code == 422
    )
    assert refus(lambda: reseau.regler_image(base, "paul", "logo", "paul/1.jpg")).status_code == 422
    assert (
        refus(lambda: reseau.regler_image(base, "louis", "photo", "louis/1.jpg")).status_code == 403
    )


def test_une_panne_du_stockage_ne_casse_pas_l_annuaire(base):
    entrer(base, "paul")
    reseau.regler_image(base, "paul", "photo", "paul/1.jpg")

    def panne(*_a, **_k):
        raise RuntimeError("stockage en panne")

    base.storage.create_signed_urls = panne
    assert reseau.cartes(base, base.tables["reseau_profils"])[0]["photoUrl"] is None


def test_la_pastille_de_l_onglet_compte_les_non_lus_hors_silencieux(base):
    # Hors du réseau : zéro, pas une erreur (l'onglet s'affiche à tout le monde).
    assert reseau.non_lus(base, "claire") == 0
    entrer(base, "paul")
    entrer(base, "helene")
    nat, dep = canal(base, "nat"), canal(base, "dep:43")
    reseau.lire_canal(base, "paul", nat)
    assert reseau.non_lus(base, "paul") == 0

    reseau.poster(base, "paul", nat, "Les miens ne comptent pas")
    reseau.poster(base, "helene", nat, "Bonjour")
    reseau.poster(base, "helene", dep, "Bonjour le département")
    assert reseau.non_lus(base, "paul") == 2
    reseau.regler_silencieux(base, "paul", dep, True)
    assert reseau.non_lus(base, "paul") == 1
    reseau.lire_canal(base, "paul", nat)
    assert reseau.non_lus(base, "paul") == 0


# ---------------------------------------------------------------------------
# Fonctions pures, et listes fermées tenues en trois endroits
# ---------------------------------------------------------------------------


def test_reprise_de_la_fiche_du_monument():
    assert reseau.genre_depuis(["chapelle", "chateau"]) == "eglise"
    assert reseau.genre_depuis(["moulin"]) == "autre"
    assert reseau.genre_depuis(None) == "autre"
    assert reseau.statut_depuis(["prive_sci", "public_commune"]) == "public"
    assert reseau.statut_depuis(["association"]) == "asso"
    assert reseau.statut_depuis(["prive_personne_physique"]) == "prive"
    assert reseau.nom_propose({"prenom": "Hélène", "nom": "martin"}) == "Hélène M."
    assert reseau.nom_propose({}) == "Membre"


def test_distance_et_decoupage():
    le_puy = {"latitude": 45.04, "longitude": 3.88}
    clermont = {"latitude": 45.78, "longitude": 3.08}
    d = reseau.distance_km(le_puy, clermont)
    assert d is not None and 95 < d < 110
    assert reseau.distance_km(le_puy, {"latitude": None, "longitude": None}) is None
    assert reseau.par_lots(["a", "b", "a", "c"], 2) == [["a", "b"], ["c"]]


def test_pagination(base):
    for i in range(2500):
        base.tables.setdefault("reseau_points", []).append(
            {"user_id": "paul", "motif": "info", "ref": f"{i:05d}", "points": 3}
        )
    base.inserer("reseau_profils", {"user_id": "paul", "nom_affiche": "Paul", "lieu": "Lieu"})
    reseau._recalculer_points(base, "paul")  # type: ignore[arg-type]
    assert base.tables["reseau_profils"][0]["points"] == 7500


def _check(colonne: str, migration: Path = MIGRATION) -> tuple[str, ...]:
    """Les valeurs du `check (<colonne> in (...))` de la migration."""
    sql = migration.read_text(encoding="utf-8")
    trouve = re.search(rf"check \({colonne} in \(([^)]*)\)\)", sql)
    assert trouve is not None, colonne
    return tuple(re.findall(r"'([a-z_]+)'", trouve.group(1)))


def test_la_base_la_route_et_le_service_ferment_les_memes_lots():
    assert _check("genre_lieu") == get_args(routes.GenreLieu) == reseau.GENRES_LIEU
    assert _check("statut") == get_args(routes.Statut) == reseau.STATUTS
    # Le lot des ouvertures a été rouvert (« ponctuel ») : la dernière contrainte fait foi.
    assert _check("ouverture", MIGRATION_LIEUX) == get_args(routes.Ouverture) == reseau.OUVERTURES
    assert get_args(routes.Image) == reseau.IMAGES
    assert _check("genre") == ("discussion", "groupe", "direct")
    roles_sql = MIGRATION_ROLES.read_text(encoding="utf-8")
    lot = re.search(r"check \(role in \(([^)]*)\)\)", roles_sql)
    assert lot is not None
    assert (
        tuple(re.findall(r"'([a-z_]+)'", lot.group(1)))
        == get_args(routes.RoleGroupe)
        == reseau.ROLES_GROUPE
    )
    assert get_args(routes.GenreInfo) == reseau.GENRES_INFO
    assert get_args(routes.Protection) == reseau.PROTECTIONS
    sql = MIGRATION.read_text(encoding="utf-8")
    infos = re.search(r"reseau_infos \(.*?check \(genre in \(([^)]*)\)\)", sql, re.S)
    assert infos and tuple(re.findall(r"'([a-z_]+)'", infos.group(1))) == reseau.GENRES_INFO


def _liste_du_front(nom: str) -> tuple[str, ...]:
    source = FRONT.read_text(encoding="utf-8")
    bloc = re.search(rf"export const {nom} = \[(.*?)\] as const;", source, re.S)
    assert bloc is not None, f"{nom} introuvable dans lib/reseau.ts"
    return tuple(re.findall(r"'([^']+)'", bloc.group(1)))


def test_le_front_declare_les_memes_listes():
    for nom, attendu in (
        ("DOMAINES", reseau.DOMAINES),
        ("TRAVAUX", reseau.TRAVAUX),
        ("AIDES_OBTENUES", reseau.AIDES_OBTENUES),
        ("OUVERTURES", reseau.OUVERTURES),
        ("STATUTS", reseau.STATUTS),
        ("GENRES_LIEU", reseau.GENRES_LIEU),
        ("GENRES_INFO", reseau.GENRES_INFO),
        ("EMOJIS", reseau.EMOJIS),
        ("BADGES", ("fondateur", "grand_aidant", "ose_demander")),
    ):
        assert _liste_du_front(nom) == attendu, nom
    source = FRONT.read_text(encoding="utf-8")
    bareme = re.search(r"export const BAREME = \{(.*?)\} as const;", source, re.S)
    assert bareme is not None
    assert {
        cle: int(points) for cle, points in re.findall(r"(\w+): (\d+)", bareme.group(1))
    } == reseau.BAREME
