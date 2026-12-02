import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { EnTetePage } from '../../components/EnTetePage';
import { EtatVide } from '../../components/EtatVide';
import { useRequete } from '../../hooks/useRequete';
import { EVENEMENT_NOTIFICATIONS_LUES, notificationService } from '../../modules/notifications/services/notificationService';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate } from '../../utils/formatage';

/** Notifications internes : demandes de devis, messages du site, alertes ; lecture individuelle ou globale. */
export function NotificationsPage() {
  const [nonLues, setNonLues] = useState(false);
  const requete = useRequete((signal) => notificationService.lister(nonLues, signal), [nonLues]);
  const [erreur, setErreur] = useState('');

  async function agir(action: () => Promise<unknown>) {
    setErreur('');
    try {
      await action();
      requete.recharger();
      window.dispatchEvent(new Event(EVENEMENT_NOTIFICATIONS_LUES));
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }

  return (
    <section>
      <EnTetePage titre="Notifications" sousTitre="Demandes reçues et opérations qui demandent votre attention" />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      <section className="panneau">
        <div className="panneau__entete">
          <label className="champ-cases__option">
            <input type="checkbox" checked={nonLues} onChange={(e) => setNonLues(e.target.checked)} /> Non lues seulement
          </label>
          {(requete.donnees?.non_lues ?? 0) > 0 && (
            <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => void agir(notificationService.toutMarquerLu)}>
              <CheckCheck size={16} aria-hidden="true" /> Tout marquer comme lu
            </button>
          )}
        </div>
        <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des notifications…">
          {({ items }) =>
            items.length ? (
              <ul className="liste-notifications">
                {items.map((notification) => (
                  <li key={notification._id} className={`liste-notifications__element${notification.lu ? '' : ' liste-notifications__element--non-lue'}`}>
                    <Link to={notification.lien} onClick={() => !notification.lu && void agir(() => notificationService.marquerLue(notification._id))}>
                      {notification.libelle}
                    </Link>
                    <span className="texte-doux">{formaterDate(notification.date)}</span>
                    {!notification.lu && (
                      <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => void agir(() => notificationService.marquerLue(notification._id))}>
                        Marquer comme lue
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EtatVide titre={nonLues ? 'Aucune notification non lue' : 'Aucune notification'} icone={Bell} />
            )
          }
        </BlocRequete>
      </section>
    </section>
  );
}
