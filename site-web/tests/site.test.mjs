import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lirePage, creerApi } from '../src/services/donnees.ts';
import { ecrirePanier, lignesDevis, lirePanier } from '../src/utils/panier.ts';

test('le panier conserve plusieurs produits au rechargement', () => {
  const valeurs = new Map();
  const stockage = { getItem: (cle) => valeurs.get(cle), setItem: (cle, valeur) => valeurs.set(cle, valeur) };
  const lignes = [{ article: 'paddy:sac', quantite: '2,5' }, { article: 'riz:', quantite: '3' }];
  ecrirePanier(stockage, lignes);
  assert.deepEqual(lirePanier(stockage), lignes);
  assert.deepEqual(lignesDevis(lirePanier(stockage)), [
    { produit_id: 'paddy', format_id: 'sac', quantite: '2.5' },
    { produit_id: 'riz', quantite: '3' },
  ]);
  assert.throws(() => lignesDevis([{ article: 'riz:', quantite: '0' }]), /quantité positive/);
  ecrirePanier(stockage, []);
  assert.deepEqual(lirePanier(stockage), []);
});

test('une fiche produit est disponible via l’API même sans pré-rendu', async () => {
  const produit = { id: 'riz', slug: 'riz-nouveau', nom: 'Riz nouveau' };
  const page = await lirePage(new URL('https://example.test/produits/riz-nouveau'), async (chemin) =>
    chemin === 'produits/riz-nouveau' ? produit : { nom: 'Riz de Niono' });
  assert.equal(page.produit, produit);
  assert.equal(page.introuvable, false);
});

test('le client public ne transmet pas de cookie de session', async () => {
  const originale = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://example.test/api/v1/site/devis');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers['Idempotency-Key'], 'demande');
    return new Response('{"reference":"DEV-1"}', { status: 201 });
  };
  try {
    const api = creerApi('https://example.test/api/v1/site/');
    const reponse = await api('devis', { method: 'POST', headers: { 'Idempotency-Key': 'demande' } });
    assert.equal(reponse.reference, 'DEV-1');
  } finally { globalThis.fetch = originale; }
});
test('le devis charge aussi les produits des pages suivantes', async () => {
  const page = await lirePage(new URL('https://example.test/devis?produit=dernier'), async (chemin) => {
    if (chemin === 'produits') return { items: [{ id: 'premier' }], categories: [], page_suivante: true };
    if (chemin === 'produits?page=2') return { items: [{ id: 'dernier' }], categories: [], page_suivante: false };
    return null;
  });
  assert.deepEqual(page.catalogue.items.map(({ id }) => id), ['premier', 'dernier']);
  assert.equal(page.selection, 'dernier');
});

test('l’accueil reste disponible si le catalogue échoue', async () => {
  const page = await lirePage(new URL('https://example.test/'), async (chemin) => {
    if (chemin === 'produits') throw new Error('Catalogue indisponible');
    return chemin === 'pages/accueil' ? { titre: 'Accueil publié' } : null;
  });
  assert.equal(page.contenu.titre, 'Accueil publié');
  assert.equal(page.catalogue, null);
});
