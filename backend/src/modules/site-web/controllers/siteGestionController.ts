import type { Request, Response } from 'express';

import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import {
  lireBooleen,
  lireChaine,
  lireCorps,
  lireEffacable,
  lireFiltreValeur,
  lireIdentifiant,
  lireListe,
  lireListeObjectIds,
  lireObjectId,
  obligatoire,
  type Donnees,
} from '../../../http/validation/validationRequete.js';
import { MODELES_SECTION, siteGestionService, type TypeContenu } from '../services/siteGestionService.js';
import { lireSlug } from './sitePublicController.js';

function lireType(valeur: unknown): TypeContenu {
  if (valeur !== 'pages' && valeur !== 'actualites') throw erreurs.ressourceIntrouvable('Type de contenu inconnu.');
  return valeur;
}

/** Champs facultatifs laissés vides dans l'éditeur (« » ou null) : traités comme absents. */
function lireSansVides(valeur: unknown): Donnees {
  return Object.fromEntries(Object.entries(lireCorps(valeur)).filter(([, contenu]) => contenu !== null && !(typeof contenu === 'string' && !contenu.trim())));
}

function lireContenu(valeur: unknown) {
  const donnees = lireSansVides(valeur);
  const sections = lireListe(donnees, 'sections') ?? [];
  if (sections.length > 16) throw erreurs.donneesInvalides('Le contenu est limité à 16 sections.', { champ: 'sections' });
  const appel = donnees.appel ? lireSansVides(donnees.appel) : null;
  return {
    titre: obligatoire(lireChaine(donnees, 'titre', { max: 140 }), 'titre'),
    description: lireChaine(donnees, 'description', { max: 300 }) ?? null,
    image_id: lireObjectId(donnees, 'image_id') ?? null,
    sections: sections.map((section, index) => {
      const bloc = lireSansVides(section);
      return {
        titre: obligatoire(lireChaine(bloc, 'titre', { max: 140 }), `sections[${index}].titre`),
        texte: obligatoire(lireChaine(bloc, 'texte', { max: 6000 }), `sections[${index}].texte`),
        image_id: lireObjectId(bloc, 'image_id') ?? null,
        modele: lireFiltreValeur(bloc, 'modele', MODELES_SECTION) ?? 'standard',
      };
    }),
    appel: appel && {
      titre: lireChaine(appel, 'titre', { max: 140 }) ?? null,
      texte: lireChaine(appel, 'texte', { max: 300 }) ?? null,
      bouton: lireChaine(appel, 'bouton', { max: 40 }) ?? null,
      image_id: lireObjectId(appel, 'image_id') ?? null,
    },
    seo_titre: lireChaine(donnees, 'seo_titre', { max: 70 }) ?? null,
    seo_description: lireChaine(donnees, 'seo_description', { max: 170 }) ?? null,
  };
}

function lireRevision(donnees: Donnees): number {
  const revision = donnees.revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw erreurs.donneesInvalides('Révision invalide.', { champ: 'revision' });
  return revision;
}

const texte = (max: number) => (d: Donnees, champ: string) => lireChaine(d, champ, { max });

export const siteGestionController = {
  async listerContenus(requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.listerContenus(lireType(requete.params.type)));
  },
  async lireContenu(requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.lireContenu(lireType(requete.params.type), lireSlug(requete.params.slug)));
  },
  async enregistrerBrouillon(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.json(
      await siteGestionService.enregistrerBrouillon(lireSession(reponse), lireType(requete.params.type), lireSlug(requete.params.slug), lireRevision(donnees), lireContenu(donnees.contenu)),
    );
  },
  async publier(requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.publier(lireSession(reponse), lireType(requete.params.type), lireSlug(requete.params.slug), lireRevision(lireCorps(requete.body))));
  },
  async depublier(requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.depublier(lireSession(reponse), lireType(requete.params.type), lireSlug(requete.params.slug)));
  },
  async listerMessages(requete: Request, reponse: Response) {
    const query = lireCorps(requete.query);
    reponse.json(await siteGestionService.listerMessages({ statut: lireFiltreValeur(query, 'statut', ['nouveau', 'traite'] as const), type: lireFiltreValeur(query, 'type', ['contact', 'collaboration'] as const) }));
  },
  async traiterMessage(requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.traiterMessage(lireSession(reponse), lireIdentifiant(requete.params.id)));
  },
  async rattacherMessage(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.json(
      await siteGestionService.rattacherMessage(lireSession(reponse), lireIdentifiant(requete.params.id), {
        type: obligatoire(lireFiltreValeur(donnees, 'type', ['fournisseur', 'client'] as const), 'type'),
        tiers_id: lireObjectId(donnees, 'tiers_id') ?? null,
        creer: lireBooleen(donnees, 'creer') ?? false,
      }),
    );
  },
  async listerMedias(_requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.listerMedias());
  },
  async televerserMedia(requete: Request, reponse: Response) {
    if (!Buffer.isBuffer(requete.body) || requete.body.length === 0) throw erreurs.donneesInvalides('Choisissez une image JPEG, PNG ou WebP de moins de 4 Mo.', { champ: 'fichier' });
    let nom = 'Image du site';
    try {
      nom = decodeURIComponent(requete.get('X-Nom-Fichier') ?? '').trim().slice(0, 150) || nom;
    } catch {
      throw erreurs.donneesInvalides('Le nom du fichier est invalide.', { champ: 'fichier' });
    }
    const type = requete.get('Content-Type')?.split(';')[0]?.trim() ?? '';
    reponse.status(201).json(await siteGestionService.televerserMedia({ contenu: requete.body, type_mime: type, nom, texte_alternatif: null }));
  },
  async modifierMedia(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const modifications: { nom?: string; texte_alternatif?: string | null } = {};
    const nom = lireChaine(donnees, 'nom', { max: 150 });
    if (nom !== undefined) modifications.nom = nom;
    const alternatif = lireEffacable(donnees, 'texte_alternatif', texte(250));
    if (alternatif !== undefined) modifications.texte_alternatif = alternatif;
    reponse.json(await siteGestionService.modifierMedia(lireIdentifiant(requete.params.id), modifications));
  },
  async supprimerMedia(requete: Request, reponse: Response) {
    await siteGestionService.supprimerMedia(lireIdentifiant(requete.params.id));
    reponse.status(204).end();
  },
  async lireProduit(requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.lireProduit(lireSession(reponse), lireIdentifiant(requete.params.id)));
  },
  async publierProduit(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.json(
      await siteGestionService.publierProduit(lireSession(reponse), lireIdentifiant(requete.params.id), {
        slug: lireSlug(donnees.slug),
        publie: lireBooleen(donnees, 'publie') ?? false,
        nom_public: lireChaine(donnees, 'nom_public', { max: 140 }) ?? null,
        resume: lireChaine(donnees, 'resume', { max: 250 }) ?? null,
        description: lireChaine(donnees, 'description', { max: 6000 }) ?? null,
        affichage_prix: lireFiltreValeur(donnees, 'affichage_prix', ['masque', 'affiche', 'sur_demande'] as const) ?? 'sur_demande',
        disponibilite_auto: lireBooleen(donnees, 'disponibilite_auto') ?? false,
        disponibilite: lireFiltreValeur(donnees, 'disponibilite', ['disponible', 'sur_commande', 'indisponible'] as const) ?? 'disponible',
        mise_en_avant: lireBooleen(donnees, 'mise_en_avant') ?? false,
        seo_titre: lireChaine(donnees, 'seo_titre', { max: 140 }) ?? null,
        seo_description: lireChaine(donnees, 'seo_description', { max: 250 }) ?? null,
        media_ids: lireListeObjectIds(donnees, 'media_ids'),
        formats_publies: lireListeObjectIds(donnees, 'formats_publies'),
      }),
    );
  },
  async lireApparence(_requete: Request, reponse: Response) {
    reponse.json(await siteGestionService.lireApparence());
  },
  async modifierApparence(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const couleur = lireChaine(donnees, 'couleur_principale', { max: 7 });
    if (couleur !== undefined && !/^#[0-9a-f]{6}$/i.test(couleur)) throw erreurs.donneesInvalides('Couleur au format #RRVVBB.', { champ: 'couleur_principale' });
    const reseaux = (donnees.reseaux ?? {}) as Donnees;
    const modifications: Record<string, unknown> = {};
    const champs: [string, unknown][] = [
      ['slogan', lireEffacable(donnees, 'slogan', texte(160))],
      ['couleur_principale', couleur],
      ['logo_id', lireEffacable(donnees, 'logo_id', lireObjectId)],
      ['image_accueil_id', lireEffacable(donnees, 'image_accueil_id', lireObjectId)],
      ['seo_titre', lireEffacable(donnees, 'seo_titre', texte(140))],
      ['seo_description', lireEffacable(donnees, 'seo_description', texte(250))],
      ['reseaux.facebook', lireEffacable(reseaux, 'facebook', texte(200))],
      ['reseaux.instagram', lireEffacable(reseaux, 'instagram', texte(200))],
      ['reseaux.linkedin', lireEffacable(reseaux, 'linkedin', texte(200))],
    ];
    for (const [champ, valeur] of champs) if (valeur !== undefined) modifications[champ] = valeur;
    reponse.json(await siteGestionService.modifierApparence(lireSession(reponse), modifications));
  },
};
