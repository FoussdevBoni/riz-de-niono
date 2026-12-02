import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { authentificationService, type ContexteSession } from '../../authentification/services/authentificationService.js';
import { campagneAgricoleService } from '../campagnes-agricoles/services/campagneAgricoleService.js';
import { siteProductionService } from '../sites-production/services/siteProductionService.js';

export async function verifierContexteProduction(
  contexte: ContexteSession,
  campagneId: string | null,
  siteId: string | null,
  options: { exigerOuverte?: boolean; dateOperation?: Date } = {},
) {
  if (campagneId && !siteId) throw erreurs.donneesInvalides('Choisissez le site associé à la campagne.', { champ: 'site_id' });
  if (!siteId && !contexte.perimetre_general) throw erreurs.accesRefuse('Votre périmètre exige de choisir un site.');
  if (siteId) {
    authentificationService.exigerSite(contexte, siteId);
    await siteProductionService.verifierSitesAttribuables([siteId], 'site_id');
    if (campagneId) await campagneAgricoleService.verifierRattachement(campagneId, siteId, options);
  }
}

export function filtreSiteProduction(contexte: ContexteSession, siteId?: string): Record<string, unknown> {
  const filtre = authentificationService.filtreParSite(contexte, siteId);
  if (siteId) return filtre;
  if (contexte.perimetre_general) return contexte.site_ids.length ? { $or: [filtre, { site_id: null }] } : filtre;
  return contexte.site_ids.length ? filtre : { site_id: { $ne: null } };
}
