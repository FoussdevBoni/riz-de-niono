import { useNavigationEdition } from '../../../../hooks/useNavigationEdition';
import { useSearchParams } from 'react-router';

import { EnTetePage } from '../../../../components/EnTetePage';
import { useSession } from '../../../authentification/hooks/useSession';
import { useCampagnesReference } from '../../campagnes-agricoles/hooks/useCampagnesAgricoles';
import { ProductionFormulaire } from '../components/ProductionFormulaire';
import { productionService } from '../services/productionService';
import { useSitesReference } from '../../sites-production/hooks/useSitesProduction';
import { useProduitsReference } from '../../../produits/hooks/useProduitsReference';
import { cheminModule } from '../../../../navigation/menusNavigation';

const BASE = cheminModule('productions');

/** /production/productions/nouveau : saisie d'une récolte en brouillon. */
export function ProductionNouveauPage() {
  const { profil } = useSession();
  const navigate = useNavigationEdition();
  const [parametres] = useSearchParams();
  const campagnes = useCampagnesReference(profil);
  const sites = useSitesReference(profil);
  const produits = useProduitsReference(profil, 'production');
  return (
    <section className="page-etroite">
      <EnTetePage titre="Saisir une récolte" sousTitre="La récolte est enregistrée en brouillon ; sa validation ajoute la quantité au stock." />
      <ProductionFormulaire
        campagnes={campagnes}
        sites={sites}
        produits={produits}
        campagneInitiale={parametres.get('campagne_id') ?? undefined}
        retour={BASE}
        onEnregistrer={async (donnees) => {
          const production = await productionService.creer(donnees);
          navigate(`${BASE}/${production._id}`, { state: { message: 'Récolte enregistrée en brouillon.' } });
        }}
      />
    </section>
  );
}
