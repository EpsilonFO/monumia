"""Routes de Monumia Réseau. Toute la logique est dans `services/reseau.py` :
ce fichier ne fait que fermer la forme des requêtes.

Chaque route passe par `get_current_user_id`, et le service refuse en 403
(`hors_reseau`) tout compte qui n'a pas encore rempli sa carte : le front lit
ce code pour afficher l'entrée dans le réseau plutôt qu'une erreur.
"""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from supabase import Client

from db import get_current_user_id, get_supabase
from services import reseau

router = APIRouter(prefix="/reseau", tags=["reseau"])

Statut = Literal["prive", "public", "asso"]
GenreLieu = Literal["chateau", "abbaye", "manoir", "eglise", "autre"]
Protection = Literal["classe", "inscrit", "abords", "spr", "non_protege"]
Ouverture = Literal["oui", "saison", "ponctuel", "projet", "non"]
GenreInfo = Literal["aide", "contact", "alerte", "evenement", "retour"]
RoleGroupe = Literal["membre", "admin"]
Image = Literal["photo", "banniere"]


class AutreLieuRequest(BaseModel):
    """Un autre monument du compte, sous le nom que le membre lui donne."""

    monument_id: str
    lieu: str = Field(min_length=1, max_length=120)


class ProfilRequest(BaseModel):
    nom: str = Field(min_length=1, max_length=80)
    lieu: str = Field(min_length=1, max_length=120)
    monument_id: str | None = None
    code_insee: str | None = Field(default=None, max_length=5)
    genre_lieu: GenreLieu = "autre"
    protection: Protection = "non_protege"
    statut: Statut = "prive"
    bio: str = Field(default="", max_length=1200)
    site: str = Field(default="", max_length=200)
    cherche: list[str] = Field(max_length=9)
    apporte: list[str] = Field(max_length=9)
    cherche_phrase: str = Field(default="", max_length=200)
    apporte_phrase: str = Field(default="", max_length=200)
    epoque: str = Field(default="", max_length=60)
    travaux: list[str] = Field(default_factory=list, max_length=8)
    aides: list[str] = Field(default_factory=list, max_length=7)
    ouverture: Ouverture | None = None
    prochain_chantier: str = Field(default="", max_length=160)
    parcours_fait: bool = False
    autres_lieux: list[AutreLieuRequest] = Field(default_factory=list, max_length=20)


class ImageRequest(BaseModel):
    chemin: str = Field(min_length=1, max_length=300)


class GroupeRequest(BaseModel):
    nom: str = Field(min_length=1, max_length=48)
    description: str = Field(min_length=1, max_length=140)
    prive: bool = False


class InvitationGroupeRequest(BaseModel):
    user_id: str


class RoleGroupeRequest(BaseModel):
    role: RoleGroupe


class SilencieuxRequest(BaseModel):
    actif: bool


class MessageRequest(BaseModel):
    texte: str = Field(min_length=1, max_length=4000)
    demande_aide: bool = False
    parent_id: str | None = None


class ReactionRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class MerciRequest(BaseModel):
    note: int = Field(ge=1, le=5)


class DirectRequest(BaseModel):
    accepte: bool = False


class InfoRequest(BaseModel):
    genre: GenreInfo
    audience: str = Field(min_length=1, max_length=40)
    texte: str = Field(min_length=1, max_length=2000)


class RecommandationRequest(BaseModel):
    domaine: str
    texte: str = Field(min_length=1, max_length=600)


# ---------------------------------------------------------------------------
# Ma carte
# ---------------------------------------------------------------------------


@router.get("/moi")
def lire_moi(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    """Ma carte, ou de quoi la préremplir si je ne suis pas encore entré."""
    profil = reseau.profil_de(supabase, user_id)
    if profil is not None:
        return {
            "profil": reseau.ma_carte(supabase, profil),
            "audiences": reseau.audiences_de(profil),
            "lieux": reseau.lieux_proposes(supabase, user_id),
        }
    comptes = (
        supabase.table("users").select("prenom, nom").eq("id", user_id).limit(1).execute().data
    )
    return {
        "profil": None,
        "audiences": [],
        "nomPropose": reseau.nom_propose(comptes[0] if comptes else {}),
        "lieux": reseau.lieux_proposes(supabase, user_id),
    }


@router.put("/moi")
def enregistrer_moi(
    body: ProfilRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    profil = reseau.enregistrer_profil(supabase, user_id, body.model_dump())
    return {"profil": reseau.ma_carte(supabase, profil), "audiences": reseau.audiences_de(profil)}


@router.put("/moi/images/{image}")
def regler_image(
    image: Image,
    body: ImageRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    """Pose ou remplace ma photo de profil ou ma bannière (fichier déjà déposé au stockage)."""
    profil = reseau.regler_image(supabase, user_id, image, body.chemin)
    return {"profil": reseau.ma_carte(supabase, profil)}


@router.delete("/moi/images/{image}")
def retirer_image(
    image: Image,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    profil = reseau.regler_image(supabase, user_id, image, None)
    return {"profil": reseau.ma_carte(supabase, profil)}


@router.get("/non-lus")
def compter_non_lus(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    """La pastille de l'onglet « Réseau ». Zéro pour qui n'y est pas entré."""
    return {"nonLus": reseau.non_lus(supabase, user_id)}


# ---------------------------------------------------------------------------
# Membres
# ---------------------------------------------------------------------------


@router.get("/membres")
def lister_membres(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.exiger_membre(supabase, user_id)
    return reseau.cartes(supabase, reseau.annuaire(supabase))


@router.get("/membres/{cible_id}")
def lire_membre(
    cible_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.profil_complet(supabase, user_id, cible_id)


@router.post("/membres/{cible_id}/relation")
def demander_relation(
    cible_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"etat": reseau.demander_relation(supabase, user_id, cible_id)}


@router.post("/membres/{cible_id}/relation/accepter")
def accepter_relation(
    cible_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"etat": reseau.accepter_relation(supabase, user_id, cible_id)}


@router.delete("/membres/{cible_id}/relation", status_code=status.HTTP_204_NO_CONTENT)
def retirer_relation(
    cible_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.exiger_membre(supabase, user_id)
    reseau.retirer_relation(supabase, user_id, cible_id)


@router.post("/membres/{cible_id}/recommandation", status_code=status.HTTP_204_NO_CONTENT)
def recommander(
    cible_id: str,
    body: RecommandationRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    if body.domaine not in reseau.DOMAINES:
        raise HTTPException(status_code=422, detail="Sujet inconnu")
    reseau.recommander(supabase, user_id, cible_id, body.domaine, body.texte)


@router.post("/membres/{cible_id}/direct")
def ouvrir_direct(
    cible_id: str,
    body: DirectRequest | None = None,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    accepte = bool(body and body.accepte)
    return {"canalId": reseau.ouvrir_direct(supabase, user_id, cible_id, accepte=accepte)}


# ---------------------------------------------------------------------------
# Barre latérale, « Pour vous », recherche
# ---------------------------------------------------------------------------


@router.get("/resume")
def lire_resume(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.resume(supabase, user_id)


@router.get("/pour-vous")
def lire_pour_vous(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.pour_vous(supabase, user_id)


@router.get("/recherche")
def rechercher(
    q: str = Query(..., min_length=2, max_length=80),
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.rechercher(supabase, user_id, q)


# ---------------------------------------------------------------------------
# Canaux et messages
# ---------------------------------------------------------------------------


@router.get("/groupes")
def lister_groupes(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.groupes(supabase, user_id)


@router.post("/groupes", status_code=status.HTTP_201_CREATED)
def creer_groupe(
    body: GroupeRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.creer_groupe(supabase, user_id, body.nom, body.description, body.prive)


@router.post("/canaux/{canal_id}/rejoindre")
def rejoindre(
    canal_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"etat": reseau.rejoindre_groupe(supabase, user_id, canal_id)}


@router.delete("/canaux/{canal_id}/adhesion", status_code=status.HTTP_204_NO_CONTENT)
def quitter(
    canal_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.quitter_canal(supabase, user_id, canal_id)


@router.post("/canaux/{canal_id}/demandes/{candidat_id}", status_code=status.HTTP_204_NO_CONTENT)
def accepter_adhesion(
    canal_id: str,
    candidat_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.trancher_adhesion(supabase, user_id, canal_id, candidat_id, accepter=True)


@router.delete("/canaux/{canal_id}/demandes/{candidat_id}", status_code=status.HTTP_204_NO_CONTENT)
def refuser_adhesion(
    canal_id: str,
    candidat_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.trancher_adhesion(supabase, user_id, canal_id, candidat_id, accepter=False)


@router.post("/canaux/{canal_id}/invitations")
def inviter_au_groupe(
    canal_id: str,
    body: InvitationGroupeRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"etat": reseau.inviter_au_groupe(supabase, user_id, canal_id, body.user_id)}


@router.delete("/canaux/{canal_id}/membres/{cible_id}", status_code=status.HTTP_204_NO_CONTENT)
def retirer_du_groupe(
    canal_id: str,
    cible_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.retirer_du_groupe(supabase, user_id, canal_id, cible_id)


@router.put("/canaux/{canal_id}/membres/{cible_id}/role", status_code=status.HTTP_204_NO_CONTENT)
def regler_role_groupe(
    canal_id: str,
    cible_id: str,
    body: RoleGroupeRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.regler_role_groupe(supabase, user_id, canal_id, cible_id, body.role)


@router.put("/canaux/{canal_id}/silencieux", status_code=status.HTTP_204_NO_CONTENT)
def regler_silencieux(
    canal_id: str,
    body: SilencieuxRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.regler_silencieux(supabase, user_id, canal_id, body.actif)


@router.get("/canaux/{canal_id}")
def lire_canal(
    canal_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.lire_canal(supabase, user_id, canal_id)


@router.post("/canaux/{canal_id}/messages", status_code=status.HTTP_201_CREATED)
def poster(
    canal_id: str,
    body: MessageRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.poster(
        supabase,
        user_id,
        canal_id,
        body.texte,
        demande_aide=body.demande_aide,
        parent_id=body.parent_id,
    )


@router.post("/messages/{message_id}/reactions")
def reagir(
    message_id: str,
    body: ReactionRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"posee": reseau.reagir(supabase, user_id, message_id, body.emoji)}


@router.post("/messages/{message_id}/merci", status_code=status.HTTP_204_NO_CONTENT)
def remercier(
    message_id: str,
    body: MerciRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.remercier(supabase, user_id, message_id, body.note)


@router.delete("/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
def supprimer_message(
    message_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    reseau.supprimer_message(supabase, user_id, message_id)


# ---------------------------------------------------------------------------
# Infos du réseau
# ---------------------------------------------------------------------------


@router.get("/infos")
def lister_infos(
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return reseau.infos(supabase, user_id)


@router.post("/infos", status_code=status.HTTP_201_CREATED)
def partager_info(
    body: InfoRequest,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"id": reseau.partager_info(supabase, user_id, body.genre, body.audience, body.texte)}


@router.post("/infos/{info_id}/recu")
def basculer_recu(
    info_id: str,
    user_id: str = Depends(get_current_user_id),
    supabase: Client = Depends(get_supabase),
):
    return {"recu": reseau.basculer_recu(supabase, user_id, info_id)}
