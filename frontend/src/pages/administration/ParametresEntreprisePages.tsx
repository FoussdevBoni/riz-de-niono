import { useChampBrouillon } from '../../hooks/useChampBrouillon';
import { useNavigationEdition } from '../../hooks/useNavigationEdition';
import { type FormEvent } from 'react';
import { Link } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { EnTetePage } from '../../components/EnTetePage';
import { FicheDonnees } from '../../components/FicheDonnees';
import { useEnvoiFormulaire } from '../../hooks/useEnvoiFormulaire';
import { useMessageNavigation } from '../../hooks/useMessageNavigation';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { parametreEntrepriseService } from '../../modules/parametres-entreprise/services/parametreEntrepriseService';
import type { ParametresEntreprise } from '../../modules/parametres-entreprise/types/parametreEntrepriseTypes';
import { formaterDate } from '../../utils/formatage';
import { texteFacultatif } from '../../utils/saisie';
import { cheminModule } from '../../navigation/menusNavigation';

const BASE = cheminModule('parametres-entreprise');

/** /administration/parametres-entreprise : coordonnées et devise ; modification avec parametres_entreprise + administration. */
export function ParametresEntreprisePage() {
  const { profil } = useSession();
  const message = useMessageNavigation();
  const requete = useRequete((signal) => parametreEntrepriseService.consulter(signal), []);
  return (
    <section className="page-etroite">
      <EnTetePage
        titre="Paramètres de l’entreprise"
        sousTitre="Coordonnées, devise, WhatsApp du site et mentions légales des documents."
        actions={
          requete.donnees &&
          possedePermission(profil, 'parametres_entreprise', 'administration') && (
            <Link to={`${BASE}/modifier`} className="bouton bouton--secondaire">
              Modifier
            </Link>
          )
        }
      />
      {message && <Alerte ton="succes">{message}</Alerte>}
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des paramètres…">
        {(parametres) => (
          <FicheDonnees
            lignes={[
              ['Nom', parametres.nom],
              ['Adresse', parametres.coordonnees.adresse],
              ['Téléphone', parametres.coordonnees.telephone],
              ['Adresse électronique', parametres.coordonnees.email],
              ['WhatsApp', parametres.whatsapp],
              ['Devise', <code key="devise">{parametres.devise}</code>],
              ['NIF', parametres.fiscal?.nif],
              ['RCCM', parametres.fiscal?.rccm],
              ['TVA', parametres.fiscal?.taux_tva != null ? `${parametres.fiscal.taux_tva} %` : 'Aucune TVA appliquée'],
              ['Mentions sur les documents', parametres.fiscal?.mentions],
              ['Modifiés le', formaterDate(parametres.updated_at)],
            ]}
          />
        )}
      </BlocRequete>
    </section>
  );
}

const CHAMPS = ['nom', 'adresse', 'telephone', 'email', 'devise', 'coordonnees', 'whatsapp', 'fiscal', 'fiscal.taux_tva'] as const;

function FormulaireParametres({ parametres }: { parametres: ParametresEntreprise }) {
  const navigate = useNavigationEdition();
  const [nom, setNom] = useChampBrouillon('nom', parametres.nom);
  const [adresse, setAdresse] = useChampBrouillon('adresse', parametres.coordonnees.adresse ?? '');
  const [telephone, setTelephone] = useChampBrouillon('telephone', parametres.coordonnees.telephone ?? '');
  const [email, setEmail] = useChampBrouillon('email', parametres.coordonnees.email ?? '');
  const [devise, setDevise] = useChampBrouillon('devise', parametres.devise);
  const [whatsapp, setWhatsapp] = useChampBrouillon('whatsapp', parametres.whatsapp ?? '');
  const [nif, setNif] = useChampBrouillon('nif', parametres.fiscal?.nif ?? '');
  const [rccm, setRccm] = useChampBrouillon('rccm', parametres.fiscal?.rccm ?? '');
  const [tva, setTva] = useChampBrouillon('taux_tva', parametres.fiscal?.taux_tva != null ? String(parametres.fiscal.taux_tva) : '');
  const [mentions, setMentions] = useChampBrouillon('mentions', parametres.fiscal?.mentions ?? '');
  const tauxSaisi = tva.trim().replace(',', '.');
  const tvaValide = tauxSaisi === '' || (/^\d{1,3}(\.\d{1,2})?$/.test(tauxSaisi) && Number(tauxSaisi) <= 100);
  const { envoi, executer, erreurChamp, erreurGenerale } = useEnvoiFormulaire();
  const deviseValide = /^[A-Za-z]{3}$/.test(devise.trim());

  function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    void executer(async () => {
      await parametreEntrepriseService.modifier({
        nom: nom.trim(),
        // Coordonnées fusionnées côté API ; une saisie vide efface le champ (null).
        coordonnees: { adresse: texteFacultatif(adresse), telephone: texteFacultatif(telephone), email: texteFacultatif(email) },
        devise: devise.trim().toUpperCase(),
        whatsapp: texteFacultatif(whatsapp),
        fiscal: { nif: texteFacultatif(nif), rccm: texteFacultatif(rccm), taux_tva: tauxSaisi === '' ? null : Number(tauxSaisi), mentions: texteFacultatif(mentions) },
      });
      navigate(BASE, { state: { message: 'Paramètres enregistrés.' } });
    });
  }

  const generale = erreurGenerale(CHAMPS);
  return (
    <form className="formulaire formulaire--carte" onSubmit={soumettre} noValidate>
      {generale && <Alerte ton="erreur">{generale}</Alerte>}
      <ChampFormulaire libelle="Nom de l’entreprise" required maxLength={150} value={nom} onChange={(evenement) => setNom(evenement.target.value)} erreur={erreurChamp('nom')} />
      <ChampFormulaire libelle="Adresse" maxLength={300} value={adresse} onChange={(evenement) => setAdresse(evenement.target.value)} erreur={erreurChamp('adresse')} />
      <div className="grille-champs">
        <ChampFormulaire libelle="Téléphone" type="tel" maxLength={30} value={telephone} onChange={(evenement) => setTelephone(evenement.target.value)} erreur={erreurChamp('telephone')} />
        <ChampFormulaire libelle="Adresse électronique" type="email" maxLength={150} value={email} onChange={(evenement) => setEmail(evenement.target.value)} erreur={erreurChamp('email')} />
      </div>
      <ChampFormulaire
        libelle="Devise"
        required
        maxLength={3}
        value={devise}
        onChange={(evenement) => setDevise(evenement.target.value)}
        erreur={erreurChamp('devise')}
        aide={deviseValide ? 'Code ISO 4217 de trois lettres, par exemple XOF.' : 'Trois lettres attendues, par exemple XOF.'}
      />
      <ChampFormulaire
        libelle="WhatsApp (site public)"
        type="tel"
        maxLength={30}
        placeholder="+223 70 00 00 00"
        value={whatsapp}
        onChange={(evenement) => setWhatsapp(evenement.target.value)}
        erreur={erreurChamp('whatsapp')}
        aide="Affiché sur le site pour être contacté directement. Laissez vide pour ne pas l’afficher."
      />
      <fieldset className="formulaire">
        <legend className="champ__libelle">Mentions légales des documents</legend>
        <p className="texte-doux">Imprimées sur les devis, factures et reçus seulement si elles sont renseignées.</p>
        <div className="grille-champs">
          <ChampFormulaire libelle="NIF" maxLength={60} value={nif} onChange={(evenement) => setNif(evenement.target.value)} />
          <ChampFormulaire libelle="RCCM" maxLength={60} value={rccm} onChange={(evenement) => setRccm(evenement.target.value)} />
          <ChampFormulaire
            libelle="Taux de TVA (%)"
            inputMode="decimal"
            maxLength={6}
            value={tva}
            onChange={(evenement) => setTva(evenement.target.value)}
            erreur={erreurChamp('fiscal.taux_tva') ?? (tvaValide ? undefined : 'Un pourcentage entre 0 et 100, ou vide.')}
            aide="Laissez vide si vous n’appliquez pas de TVA."
          />
        </div>
        <label className="champ">
          <span className="champ__libelle">Autres mentions</span>
          <textarea className="champ__saisie" rows={3} maxLength={500} value={mentions} onChange={(evenement) => setMentions(evenement.target.value)} />
        </label>
      </fieldset>
      <div className="formulaire__actions">
        <Link to={BASE} className="bouton bouton--secondaire">
          Annuler
        </Link>
        <button type="submit" className="bouton" disabled={envoi || !nom.trim() || !deviseValide || !tvaValide}>
          {envoi ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  );
}

/** /administration/parametres-entreprise/modifier. */
export function ParametresEntrepriseModifierPage() {
  const requete = useRequete((signal) => parametreEntrepriseService.consulter(signal), []);
  return (
    <section className="page-etroite">
      <EnTetePage titre="Modifier les paramètres" />
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des paramètres…">
        {(parametres) => <FormulaireParametres parametres={parametres} />}
      </BlocRequete>
    </section>
  );
}
