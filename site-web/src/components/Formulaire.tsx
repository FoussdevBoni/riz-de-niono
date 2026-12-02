import { useEffect, useRef, useState } from 'react';
import { ecrirePanier, lignesDevis, lirePanier } from '../utils/panier';

import type { FormEvent } from 'react';
import { useEnvoiPublic } from '../hooks/useEnvoiPublic';
import type { ApiSite, LignePanier, Produit } from '../types/site';

export function Formulaire({ type, produits, selection, api }: { type: string; produits: Produit[]; selection: string; api?: ApiSite }) {
  const mutation = useEnvoiPublic(api, type);
  const devis = type === 'devis';
  const collaboration = type === 'collaboration';
  const [lignes, setLignes] = useState<LignePanier[]>([{ article: '', quantite: '' }]);
  const [charge, setCharge] = useState(false);
  const [erreur, setErreur] = useState('');
  const [reference, setReference] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const jeton = useRef<{ cle: string; commence: number } | null>(null);
  useEffect(() => {
    jeton.current = { cle: crypto.randomUUID(), commence: Date.now() };
    if (devis) {
      const enregistrees = lirePanier(window.localStorage);
      if (selection && !enregistrees.some(({ article }) => article.split(':')[0] === selection)) {
        const produit = produits.find(({ id }) => id === selection);
        if (produit && enregistrees.length < 20) enregistrees.push({ article: selection + ':' + (produit.formats?.[0]?.id ?? ''), quantite: '' });
      }
      if (enregistrees.length) setLignes(enregistrees);
    }
    setCharge(true);
  }, [devis, selection, produits]);
  useEffect(() => {
    if (devis && charge) ecrirePanier(window.localStorage, lignes);
  }, [charge, devis, lignes]);

  async function envoyer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur('');
    setEnvoi(true);
    try {
      const champs = Object.fromEntries(Array.from(new FormData(event.currentTarget), ([cle, valeur]) => [cle, String(valeur).trim()]).filter(([, valeur]) => valeur));
      if (!api || !jeton.current) return;
      const { cle, commence } = jeton.current;
      if (collaboration) champs.sujet = 'Collaboration';
      const reponse = await mutation.mutateAsync({
        cle,
        donnees: { ...champs, commence_at: commence, ...(devis ? { lignes: lignesDevis(lignes) } : {}) },
      });
      if (devis) setLignes([]);
      setReference(reponse.reference);
    } catch (cause) { setErreur(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
    finally { setEnvoi(false); }
  }

  if (reference) return <p className="message succes" role="status">Envoi reçu. Votre référence est {reference}.</p>;
  return <form className="formulaire" onSubmit={envoyer}>
    {erreur && <p className="message" role="alert">{erreur}</p>}
    <label className="piege" aria-hidden="true">Site web<input name="site_web" tabIndex={-1} autoComplete="off" /></label>
    <label>Nom<input name="nom" autoComplete="name" maxLength={120} required /></label>
    <div className="deux"><label>Téléphone<input name="telephone" type="tel" autoComplete="tel" maxLength={40} /></label>
      <label>E-mail<input name="email" type="email" autoComplete="email" /></label></div>
    <p className="aide">Indiquez un téléphone ou un e-mail pour être recontacté.</p>
    {devis ? <>
      <div className="deux"><label>Entreprise<input name="entreprise" maxLength={120} /></label>
        <label>Lieu de livraison<input name="lieu_livraison" maxLength={240} /></label></div>
      <fieldset><legend>Produits demandés</legend>
        {lignes.map((ligne, index) => {
          const actualiser = (champ: keyof LignePanier, valeur: string) => setLignes((avant) => avant.map((element, i) => i === index ? { ...element, [champ]: valeur } : element));
          const options = produits.flatMap((produit) => (produit.formats?.length ? produit.formats : [{ id: '', libelle: '' }]).map((format) => ({
            valeur: produit.id + ':' + format.id, nom: produit.nom + (format.libelle ? ' · ' + format.libelle : ''),
          })));
          return <div className="ligne-article" key={index}>
            <label>Produit et format<select value={ligne.article} onChange={(event) => actualiser('article', event.target.value)}>
              <option value="">Choisir un produit</option>
              {ligne.article && !options.some(({ valeur }) => valeur === ligne.article) && <option value={ligne.article} disabled>Produit devenu indisponible</option>}
              {options.map(({ valeur, nom }) => <option key={valeur} value={valeur}>{nom}</option>)}
            </select></label>
            <label>Quantité<input inputMode="decimal" value={ligne.quantite} onChange={(event) => actualiser('quantite', event.target.value)} /></label>
            {lignes.length > 1 && <button className="discret" type="button" onClick={() => setLignes(lignes.filter((_, i) => i !== index))}>Retirer</button>}
          </div>;
        })}
        <button className="bouton secondaire" type="button" disabled={lignes.length >= 20} onClick={() => setLignes([...lignes, { article: '', quantite: '' }])}>Ajouter un produit</button>
      </fieldset>
    </> : collaboration ? <label>Proposition<select name="sous_type" required>
      <option value="fourniture">Fourniture</option><option value="distribution">Distribution</option>
      <option value="service">Service</option><option value="partenariat">Partenariat</option><option value="autre">Autre</option>
    </select></label> : <label>Sujet<input name="sujet" maxLength={120} required /></label>}
    <label>Message<textarea name="message" rows={5} maxLength={3000} required={!devis} /></label>
    <button type="submit" className="bouton" disabled={!charge || envoi}>{envoi ? 'Envoi…' : 'Envoyer'}</button>
  </form>;
}