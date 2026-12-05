-- Monumia Réseau : administrateurs de groupe, invitations et mode silencieux
-- (2026-12-05).
--
-- Trois ajouts à l'adhésion d'un membre à un canal (`reseau_canal_membres`) :
--
--   * `role` — `admin` ou `membre`. Dans un groupe, les administrateurs
--     invitent (seuls dans un groupe privé), tranchent les demandes d'entrée,
--     retirent un membre, nomment d'autres administrateurs et retirent un
--     message. Le créateur l'est d'office ; un groupe garde toujours au moins
--     un administrateur tant qu'il a un membre (`services/reseau.py`).
--   * `etat = 'invite'` — un membre du groupe a proposé l'entrée, l'invité n'a
--     pas encore répondu. `invite_par` dit qui, pour l'écrire à l'invité.
--   * `silencieux` — le membre ne veut plus être sollicité par ce canal : la
--     barre latérale n'y compte plus de non-lus, et Monumia ne le désigne plus
--     pour répondre aux demandes d'aide qui y sont posées.

alter table public.reseau_canal_membres
    add column role text not null default 'membre' check (role in ('membre', 'admin')),
    add column silencieux boolean not null default false,
    add column invite_par uuid references public.users (id) on delete set null;

alter table public.reseau_canal_membres
    drop constraint reseau_canal_membres_etat_check;
alter table public.reseau_canal_membres
    add constraint reseau_canal_membres_etat_check check (etat in ('membre', 'demande', 'invite'));

-- Le créateur de chaque groupe en devient l'administrateur.
update public.reseau_canal_membres m
set role = 'admin'
from public.reseau_canaux c
where c.id = m.canal_id
  and c.genre = 'groupe'
  and c.createur_id = m.user_id
  and m.etat = 'membre';

-- Un groupe que son créateur a quitté (ou dont le compte a disparu) : son plus
-- ancien membre le reprend.
update public.reseau_canal_membres m
set role = 'admin'
from public.reseau_canaux c
where c.id = m.canal_id
  and c.genre = 'groupe'
  and m.etat = 'membre'
  and not exists (
      select 1
      from public.reseau_canal_membres a
      where a.canal_id = m.canal_id and a.etat = 'membre' and a.role = 'admin'
  )
  and m.user_id = (
      select o.user_id
      from public.reseau_canal_membres o
      where o.canal_id = m.canal_id and o.etat = 'membre'
      order by o.created_at, o.user_id
      limit 1
  );
