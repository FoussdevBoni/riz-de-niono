import { useState } from 'react';
import { Link } from 'react-router';

import { clientHttp } from '../../api/clientHttp';
import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { EnTetePage } from '../../components/EnTetePage';
import { useRequete } from '../../hooks/useRequete';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate } from '../../utils/formatage';

interface Notification {
  _id: string;
  lien: string;
  libelle: string;
  date: string;
  lu: boolean;
}

export function NotificationsPage() {
  const requete = useRequete((signal) => clientHttp.get<{ items: Notification[] }>('/notifications', undefined, signal), []);
  const [erreur, setErreur] = useState('');
  async function lire(id: string) {
    setErreur('');
    try {
      await clientHttp.post(`/notifications/${id}/lecture`);
      requete.recharger();
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }
  return <section>
    <EnTetePage titre="Notifications" />
    {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
    <BlocRequete {...requete} libelleChargement="Chargement des notifications…">
      {({ items }) => items.length ? items.map((notification) => (
        <article key={notification._id} className="carte">
          <p><Link to={notification.lien}>{notification.libelle}</Link> · {formaterDate(notification.date)}</p>
          {!notification.lu && <button className="bouton bouton--secondaire bouton--petit" type="button" onClick={() => void lire(notification._id)}>
            Marquer comme lue
          </button>}
        </article>
      )) : <p>Aucune notification.</p>}
    </BlocRequete>
  </section>;
}