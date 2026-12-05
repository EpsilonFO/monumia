-- Monumia Réseau : photo et bannière, plusieurs lieux par membre, ouverture
-- ponctuelle, et retrait du parrainage (2026-12-05).


-- ---------------------------------------------------------------------------
-- 1. Le parrainage est retiré
-- ---------------------------------------------------------------------------
-- Il sera repris plus tard, autrement. Rien n'en reste : ni les invitations,
-- ni le lien parrain → filleul, ni le « parrain d'expérience » qui n'existait
-- que sur la page de parrainage. L'index `idx_reseau_profils_parrain` tombe
-- avec sa colonne.
drop table public.reseau_parrainages;

alter table public.reseau_profils
    drop column parrain_id,
    drop column mentor;


-- ---------------------------------------------------------------------------
-- 2. Photo de profil et bannière
-- ---------------------------------------------------------------------------
-- Des CHEMINS dans le bucket privé `documents`, sous le dossier du compte
-- (`<user_id>/…`), comme les photos de monument : jamais d'URL publique, le
-- backend signe un lien à la lecture (`services/reseau.py::_signer`).
alter table public.reseau_profils
    add column photo text,
    add column banniere text;


-- ---------------------------------------------------------------------------
-- 3. Plusieurs lieux par membre
-- ---------------------------------------------------------------------------
-- Les colonnes existantes (`lieu`, `commune`, `genre_lieu`…) décrivent le lieu
-- PRINCIPAL : c'est lui qui place le membre sur la carte et qui s'affiche à
-- côté de son nom. `autres_lieux` porte les autres monuments du compte qu'il
-- présente, recopiés de leur fiche comme le principal :
--   [{monument_id, lieu, code_insee, commune, departement, departement_num,
--     region, region_code, genre_lieu, protection}]
-- Un membre rejoint les discussions (région, département, type de lieu) de
-- chacun de ses lieux.
alter table public.reseau_profils
    add column autres_lieux jsonb not null default '[]'::jsonb;


-- ---------------------------------------------------------------------------
-- 4. Ouverture au public : « ponctuellement »
-- ---------------------------------------------------------------------------
-- Entre « en saison » et « en projet » : les lieux ouverts aux Journées du
-- patrimoine ou lors d'évènements. C'est la réponse la plus fréquente du
-- questionnaire des projets, dont le parcours du lieu est désormais repris.
alter table public.reseau_profils
    drop constraint reseau_profils_ouverture_check;
alter table public.reseau_profils
    add constraint reseau_profils_ouverture_check
    check (ouverture in ('oui', 'saison', 'ponctuel', 'projet', 'non'));
