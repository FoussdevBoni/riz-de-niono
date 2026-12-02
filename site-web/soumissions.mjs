const envois = new Map();

export async function rateLimit(req, type) {
  const maintenant = Date.now();
  if (envois.size >= 2000) {
    for (const [cle, etat] of envois) if (etat.fin <= maintenant) envois.delete(cle);
    if (envois.size >= 2000) throw Object.assign(new Error('Réessayez dans quelques minutes.'), { statut: 429 });
  }
  const cle = `${req.socket.remoteAddress}:${type}`;
  const existant = envois.get(cle);
  const etat = existant && existant.fin > maintenant ? existant : { compteur: 0, fin: maintenant + 900_000 };
  etat.compteur++;
  envois.set(cle, etat);
  if (etat.compteur > 10) throw Object.assign(new Error('Trop d’envois. Réessayez dans quelques minutes.'), { statut: 429 });
}

export async function requeteFormulaire(req) {
  if (!(req.headers['content-type'] ?? '').startsWith('application/x-www-form-urlencoded')) {
    throw Object.assign(new Error('Formulaire invalide.'), { statut: 415 });
  }
  const morceaux = [];
  let taille = 0;
  for await (const morceau of req) {
    taille += morceau.length;
    if (taille > 24_000) throw Object.assign(new Error('Formulaire trop volumineux.'), { statut: 413 });
    morceaux.push(morceau);
  }
  const formulaire = new URLSearchParams(Buffer.concat(morceaux).toString('utf8'));
  const champs = ['cle', 'commence_at', 'site_web', 'nom', 'telephone', 'email', 'entreprise', 'lieu_livraison', 'sujet', 'message'];
  const champsSaisis = Object.fromEntries(champs.flatMap((champ) => {
    const valeur = formulaire.get(champ)?.trim();
    return valeur ? [[champ, valeur]] : [];
  }));
  const articles = formulaire.getAll('article');
  const quantites = formulaire.getAll('quantite');
  return {
    ...champsSaisis,
    ...(articles.length ? {
      lignes: articles.flatMap((article, index) => {
        if (!article) return [];
        const [produit_id, format_id] = article.split(':');
        return [{ produit_id, ...(format_id ? { format_id } : {}), quantite: quantites[index]?.replace(',', '.') }];
      }),
    } : {}),
  };
}
