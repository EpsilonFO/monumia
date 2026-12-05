import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PhotoCropDialog, type CadreRecadrage } from '@/components/monument/PhotoCropDialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ImageProfil } from '@/types';
import { reseauService } from '@/services/reseau.service';
import { useGestes } from './gestes';
import { Icone } from './Icone';

/** 8 Mo : une photo d'appareil passe, le recadrage la ramène à quelques centaines de ko. */
const TAILLE_MAX = 8 * 1024 * 1024;
const FORMATS = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Photo carrée, montrée en rond dans le cadre puis en carré arrondi partout ;
 * bannière large et basse, aux proportions du haut de la page de profil.
 */
const CADRES: Record<ImageProfil, CadreRecadrage> = {
  photo: { vueL: 220, vueH: 220, sortieL: 512, sortieH: 512, rond: true },
  banniere: { vueL: 320, vueH: 80, sortieL: 1600, sortieH: 400 },
};

/**
 * Le bouton qui change sa photo de profil ou sa bannière, posé sur l'image
 * elle-même. Toute image passe par le recadrage avant de partir. Pour la photo,
 * le cadre est exactement ce que les autres verront ; la bannière, elle, remplit
 * un bandeau dont les proportions changent avec l'écran, d'où sa consigne.
 */
export function ModifierImage({
  image,
  presente,
  userId,
  className,
}: {
  image: ImageProfil;
  /** Une image est déjà en place : le bouton propose alors aussi de la retirer. */
  presente: boolean;
  userId: string;
  className: string;
}) {
  const { t } = useTranslation('reseau');
  const { erreur } = useGestes();
  const champ = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const libelle = t(`profil.images.${image}.${presente ? 'changer' : 'ajouter'}`);

  const parcourir = () => champ.current?.click();

  function choisir(fichier: File | undefined) {
    if (champ.current) champ.current.value = '';
    if (!fichier) return;
    if (!FORMATS.includes(fichier.type)) {
      toast.error(t('profil.images.format'));
      return;
    }
    if (fichier.size > TAILLE_MAX) {
      toast.error(t('profil.images.tropLourde'));
      return;
    }
    setSource(fichier);
  }

  async function enregistrer(recadree: File) {
    setEnvoi(true);
    try {
      await reseauService.reglerImage(image, recadree, userId);
      setSource(null);
      toast.success(t(`profil.images.${image}.faite`));
    } catch (e) {
      erreur(e);
    } finally {
      setEnvoi(false);
    }
  }

  async function retirer() {
    try {
      await reseauService.retirerImage(image);
      toast(t(`profil.images.${image}.retiree`));
    } catch (e) {
      erreur(e);
    }
  }

  return (
    <>
      <input
        ref={champ}
        type="file"
        accept={FORMATS.join(',')}
        hidden
        onChange={(e) => choisir(e.target.files?.[0])}
      />
      {presente ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={className} aria-label={libelle} title={libelle}>
              <Icone nom="photo" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={parcourir}>{libelle}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => void retirer()}>
              {t(`profil.images.${image}.retirer`)}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <button type="button" className={className} onClick={parcourir} aria-label={libelle} title={libelle}>
          <Icone nom="photo" />
        </button>
      )}
      <PhotoCropDialog
        open={source !== null}
        onOpenChange={(ouvert) => !ouvert && !envoi && setSource(null)}
        source={source}
        busy={envoi}
        onCropped={enregistrer}
        onChooseAnother={parcourir}
        cadre={CADRES[image]}
        titre={t(`profil.images.${image}.recadrer`)}
        description={t(`profil.images.${image}.consigne`)}
      />
    </>
  );
}
