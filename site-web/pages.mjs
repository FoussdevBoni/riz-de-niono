export const navigation = [
  ['/', 'Accueil'], ['/a-propos', 'À propos'], ['/activites', 'Nos activités'],
  ['/produits', 'Nos produits'], ['/actualites', 'Actualités'], ['/contact', 'Contact'],
];

export const textes = {
  accueil: { titre: 'Le riz de Niono', description: 'Découvrez nos activités, consultez le catalogue et demandez un devis pour votre achat de riz.' },
  'a-propos': { titre: 'À propos', description: 'Riz de Niono présente ses activités dans la filière riz, de la production à la commercialisation.' },
  activites: {
    titre: 'Nos activités',
    description: 'Production, transformation et commercialisation du riz.',
    sections: [
      { titre: 'Production', texte: 'Les travaux agricoles accompagnent la culture du riz jusqu’à la récolte.' },
      { titre: 'Transformation', texte: 'Le paddy est préparé et transformé avant le conditionnement du riz.' },
      { titre: 'Commercialisation', texte: 'Le catalogue présente les produits et formats que vous pouvez demander pour votre achat.' },
    ],
  },
  contact: { titre: 'Contact', description: 'Pour une question, une commande ou une proposition de collaboration, adressez un message à l’équipe.' },
};

export const h = (texte) => String(texte ?? '').replace(/[&<>"']/g, (caractere) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[caractere]);

export function cadre({ entreprise, chemin, origine, titre, description, contenu }) {
  const marque = entreprise.nom;
  const url = origine + chemin;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(titre)} | ${h(marque)}</title>
<meta name="description" content="${h(description)}">
<meta property="og:type" content="website"><meta property="og:title" content="${h(titre)}">
<meta property="og:description" content="${h(description)}"><meta property="og:url" content="${h(url)}">
<link rel="canonical" href="${h(url)}"><link rel="stylesheet" href="/style.css">
<script src="/formulaire.js" defer></script></head><body>
<a class="evitement" href="#contenu">Aller au contenu</a>
<header class="entete"><div class="largeur barre"><a class="marque" href="/">${h(marque)}</a>
<nav aria-label="Navigation principale">${navigation.map(([lien, nom]) => `<a href="${lien}"${chemin === lien ? ' aria-current="page"' : ''}>${nom}</a>`).join('')}</nav>
<a class="bouton secondaire" href="/devis">Demander un devis</a></div></header>
<main id="contenu">${contenu}</main>
<footer><div class="largeur pied"><strong>${h(marque)}</strong><a href="/collaboration">Collaborer avec nous</a><a href="/contact">Nous contacter</a></div></footer>
</body></html>`;
}

export function entete(titre, description, principal = false) {
  return `<div class="introduction${principal ? ' accueil' : ''}"><div class="largeur">
<h1>${h(titre)}</h1>${description ? `<p>${h(description)}</p>` : ''}
${principal ? '<div class="actions"><a class="bouton" href="/produits">Voir les produits</a><a class="bouton secondaire" href="/devis">Demander un devis</a></div>' : ''}
</div></div>`;
}

export function sections(document) {
  return document.sections?.length ? `<div class="largeur sections">${document.sections.map((bloc) => `<section>
<h2>${h(bloc.titre)}</h2><p class="prose">${h(bloc.texte)}</p></section>`).join('')}</div>` : '';
}

export function prix(montant, affichage) {
  if (affichage === 'masque') return '';
  return montant && Number.isFinite(Number(montant))
    ? `${new Intl.NumberFormat('fr-FR').format(Number(montant))} FCFA`
    : 'Prix sur demande';
}

const disponibilites = { disponible: 'Disponible', sur_commande: 'Sur commande', indisponible: 'Indisponible' };

function image(image) {
  if (!image || !String(image.url).startsWith('https://res.cloudinary.com/')) return '';
  return `<img class="image-produit" src="${h(image.url)}" alt="${h(image.texte)}" loading="lazy">`;
}

export function cartes(produits) {
  if (!produits.length) return '<p>Aucun produit ne correspond à votre recherche.</p>';
  return `<div class="grille">${produits.map((produit) => `<article class="carte">
${image(produit.images?.[0])}
<h3><a href="/produits/${encodeURIComponent(produit.slug)}">${h(produit.nom)}</a></h3>
${produit.resume ? `<p>${h(produit.resume)}</p>` : ''}
<p class="disponibilite">${h(disponibilites[produit.disponibilite])}</p>
${prix(produit.prix, produit.affichage_prix) ? `<p>${h(prix(produit.prix, produit.affichage_prix))}</p>` : ''}
</article>`).join('')}</div>`;
}

export function detailProduit(produit) {
  return entete(produit.nom, produit.resume) + `<div class="largeur sections">
<section><p class="disponibilite">${h(disponibilites[produit.disponibilite])}</p>
<p class="prose">${h(produit.description)}</p>
${produit.images?.length ? `<div class="grille">${produit.images.map(image).join('')}</div>` : ''}
<p>${h(prix(produit.prix, produit.affichage_prix))}</p>
${produit.formats.length ? '<h2>Formats</h2><ul>' + produit.formats.map((format) => `<li>${h(format.libelle)} ${h(prix(format.prix, produit.affichage_prix))}</li>`).join('') + '</ul>' : ''}
<a class="bouton" href="/devis?produit=${encodeURIComponent(produit.id)}">Demander un devis</a></section></div>`;
}

function coordonnees(entreprise) {
  const { adresse, telephone, email } = entreprise.coordonnees ?? {};
  const chiffres = String(telephone ?? '').replace(/[^0-9+]/g, '');
  return `<div class="coordonnees">
${adresse ? `<p>${h(adresse)}</p>` : ''}
${email ? `<p><a href="mailto:${h(email)}">${h(email)}</a></p>` : ''}
${chiffres ? `<p><a href="tel:${h(chiffres)}">${h(telephone)}</a></p>` : ''}
${/^\+\d{8,15}$/.test(chiffres) ? `<p><a href="https://wa.me/${chiffres.slice(1)}">WhatsApp</a></p>` : ''}</div>`;
}

function choixArticles(produits, preselection) {
  const options = produits.map((produit) => {
    const formats = produit.formats.length ? produit.formats : [{ id: '', libelle: '' }];
    return formats.map((format) => `<option value="${h(produit.id)}:${h(format.id)}"${produit.id === preselection && format === formats[0] ? ' selected' : ''}>${h(produit.nom)}${format.libelle ? ' · ' + h(format.libelle) : ''}</option>`).join('');
  }).join('');
  const ligne = `<div class="ligne-article"><label>Produit et format<select name="article"><option value="">Choisir un produit</option>${options}</select></label>
<label>Quantité<input name="quantite" inputmode="decimal" placeholder="Ex. 10"></label><button class="discret retirer" type="button">Retirer</button></div>`;
  return `<fieldset><legend>Produits demandés</legend><div id="lignes">${ligne}</div>
<template id="ligne">${ligne.replace(' selected', '')}</template>
<button class="bouton secondaire" type="button" id="ajouter" hidden>Ajouter un produit</button></fieldset>`;
}

export function formulaire(type, entreprise, { produits = [], preselection, message, succes } = {}) {
  const devis = type === 'devis';
  const collaboration = type === 'collaboration';
  const titre = devis ? 'Demander un devis' : collaboration ? 'Collaborer avec nous' : 'Écrire à l’équipe';
  const statut = message ? `<p class="message${succes ? ' succes' : ''}" role="status">${h(message)}</p>` : '';
  if (succes) return `<div class="largeur sections">${statut}<a class="bouton secondaire" href="/">Retour à l’accueil</a></div>`;
  return `<section class="largeur sections contact"><div>${type === 'contact' ? `<h2>${titre}</h2>` : ''}
${statut}
<form method="post" action="/${type}" class="formulaire">
<input type="hidden" name="cle" value="${crypto.randomUUID()}"><input type="hidden" name="commence_at" value="${Date.now()}">
<label class="piege">Site web<input name="site_web" tabindex="-1" autocomplete="off"></label>
<label>Nom<input name="nom" autocomplete="name" maxlength="120" required></label>
<div class="deux"><label>Téléphone<input name="telephone" type="tel" autocomplete="tel" maxlength="40"></label>
<label>E-mail<input name="email" type="email" autocomplete="email"></label></div>
<p class="aide">Indiquez un téléphone ou un e-mail pour être recontacté.</p>
${devis ? `<div class="deux"><label>Entreprise<input name="entreprise" maxlength="120"></label>
<label>Lieu de livraison<input name="lieu_livraison" maxlength="240"></label></div>${choixArticles(produits, preselection)}`
  : collaboration ? `<label>Proposition<select name="sujet" required><option>Fourniture</option><option>Distribution</option><option>Service</option><option>Partenariat</option></select></label>`
    : '<label>Sujet<input name="sujet" maxlength="120" required></label>'}
<label>Message<textarea name="message" rows="5" maxlength="3000"${devis ? '' : ' required'}></textarea></label>
<button type="submit" class="bouton">Envoyer ${devis ? 'la demande' : 'le message'}</button>
</form></div>${devis ? '' : coordonnees(entreprise)}</section>`;
}
