/**
 * Tests du site public et de son administration intégrée (docs/v2/08) : brouillon séparé du contenu
 * publié, révision concurrente, projection publique sans donnée interne, devis et messages publics
 * idempotents et protégés, limite par visiteur relayé par le serveur du site, notifications aux
 * utilisateurs habilités, recherche globale et accueil.
 * Base Atlas de tests V2 ; les données créées portent le préfixe « SITE-<suffixe> » et sont supprimées.
 * Utilisation : npm run test:site
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

import mongoose from 'mongoose';

import { creerApplication } from '../src/app.js';
import { configuration } from '../src/config/configuration.js';
import { connecterMongo, deconnecterMongo } from '../src/database/connexionMongo.js';
import { initialiserComptesTests } from '../src/database/comptesTests.js';

interface Reponse {
  statut: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  corps: any;
}

const suffixe = Date.now().toString(36);
const prefixe = `SITE-${suffixe}`;
const slug = `site-${suffixe}`;
let serveur: Server;
let urlApi: string;
let jetonAdmin: string;
let jetonAgent: string;
const ref: Record<string, string> = {};

async function appel(methode: string, chemin: string, jeton?: string, corps?: unknown, entetes: Record<string, string> = {}): Promise<Reponse> {
  const enTetes: Record<string, string> = { ...entetes };
  if (jeton) enTetes.Authorization = `Bearer ${jeton}`;
  if (corps !== undefined) enTetes['Content-Type'] = 'application/json';
  const reponse = await fetch(urlApi + chemin, { method: methode, headers: enTetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const texte = await reponse.text();
  return { statut: reponse.status, corps: texte ? JSON.parse(texte) : undefined };
}

function attendu(reponse: Reponse, statut: number, code?: string): Reponse {
  assert.equal(reponse.statut, statut, JSON.stringify(reponse.corps));
  if (code) assert.equal(reponse.corps?.erreur?.code, code);
  return reponse;
}

async function connecter(email: string, motDePasse: string): Promise<string> {
  return attendu(await appel('POST', '/auth/connexion', undefined, { email, mot_de_passe: motDePasse, mode: 'jeton' }), 200).corps.jeton;
}

const debutSaisie = () => Date.now() - 5000;

async function envoyer(type: string, cle: string, corps: object, entetes: Record<string, string> = {}): Promise<Reponse> {
  return appel('POST', `/site/${type}`, undefined, { nom: prefixe, email: 'visiteur@example.test', commence_at: debutSaisie(), ...corps }, { 'Idempotency-Key': cle, ...entetes });
}

before(async () => {
  await connecterMongo(configuration.mongodbBaseTests);
  const { administrateur, limite } = await initialiserComptesTests();
  serveur = creerApplication().listen(0);
  urlApi = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api/v1`;
  jetonAdmin = await connecter(administrateur.email, administrateur.mot_de_passe);
  jetonAgent = await connecter(limite.email, limite.mot_de_passe);
  const categorie = attendu(await appel('POST', '/categories-produits', jetonAdmin, { code: `${prefixe}-CAT`, nom: `${prefixe} Riz` }), 201).corps._id;
  ref.categorie = categorie;
  ref.produit = attendu(
    await appel('POST', '/produits', jetonAdmin, { code: `${prefixe}-RP`, nom: `${prefixe} Riz parfumé`, categorie_id: categorie, unite_stock: 'kg', activites: ['commercialisation'], stockable: true, prix_vente: '650' }),
    201,
  ).corps._id;
  ref.sac = attendu(await appel('POST', `/produits/${ref.produit}/formats`, jetonAdmin, { libelle: 'Sac de 25 kg', contenance: '25', prix_vente: '16000' }), 201).corps._id;
});

after(async () => {
  serveur?.close();
  const base = mongoose.connection.db;
  if (base) {
    await base.collection('site_actualites').deleteOne({ slug });
    await base.collection('devis').deleteMany({ 'demandeur.nom': prefixe });
    await base.collection('messages_site').deleteMany({ nom: prefixe });
    await base.collection('notifications').deleteMany({ libelle: { $regex: prefixe } });
    await base.collection('formats_produits').deleteMany({ produit_id: new mongoose.Types.ObjectId(ref.produit) });
    await base.collection('produits').deleteOne({ _id: new mongoose.Types.ObjectId(ref.produit) });
    await base.collection('categories_produits').deleteOne({ _id: new mongoose.Types.ObjectId(ref.categorie) });
  }
  await deconnecterMongo();
});

describe('Contenus du site', () => {
  it('sépare le brouillon de la version publiée et refuse une révision périmée', async () => {
    const chemin = `/site-gestion/actualites/${slug}`;
    const brouillon = attendu(await appel('PATCH', chemin, jetonAdmin, { revision: 0, contenu: { titre: 'Récolte 2026', sections: [{ titre: 'Bilan', texte: 'Texte publié' }] } }), 200).corps;
    attendu(await appel('GET', `/site/actualites/${slug}`), 404);
    attendu(await appel('POST', `${chemin}/publication`, jetonAdmin, { revision: 0 }), 409, 'revision_modifiee');
    const publie = attendu(await appel('POST', `${chemin}/publication`, jetonAdmin, { revision: brouillon.revision }), 200).corps;
    attendu(await appel('PATCH', chemin, jetonAdmin, { revision: publie.revision, contenu: { titre: 'Brouillon non visible', sections: [] } }), 200);
    const visible = attendu(await appel('GET', `/site/actualites/${slug}`), 200).corps;
    assert.equal(visible.titre, 'Récolte 2026');
    assert.equal(visible.revision, undefined);
    assert.equal(visible.brouillon, undefined);
    attendu(await appel('POST', `${chemin}/retrait`, jetonAdmin, {}), 200);
    attendu(await appel('GET', `/site/actualites/${slug}`), 404);
  });

  it('réserve l’administration aux utilisateurs habilités', async () => {
    attendu(await appel('GET', '/site-gestion/messages'), 401);
    attendu(await appel('PATCH', `/site-gestion/actualites/${slug}`, jetonAgent, { revision: 0, contenu: { titre: 'x', sections: [] } }), 403);
  });
});

describe('Catalogue public', () => {
  it('publie un produit et ses formats sans exposer prix masqué, code ni stock', async () => {
    attendu(await appel('GET', `/site/produits/${slug}`), 404);
    attendu(
      await appel('PATCH', `/site-gestion/produits/${ref.produit}`, jetonAdmin, {
        slug,
        publie: true,
        affichage_prix: 'masque',
        nom_public: `${prefixe} Riz parfumé de Niono`,
        formats_publies: [ref.sac],
      }),
      200,
    );
    const produit = attendu(await appel('GET', `/site/produits/${slug}`), 200).corps;
    assert.equal(produit.nom, `${prefixe} Riz parfumé de Niono`);
    assert.equal(produit.prix, null);
    assert.deepEqual(produit.formats.map((f: { libelle: string; prix: string | null }) => [f.libelle, f.prix]), [['Sac de 25 kg', null]]);
    for (const champ of ['code', 'stockable', 'prix_vente', 'activites', 'quantite_presente', 'cout_moyen']) assert.equal(produit[champ], undefined, champ);
    const liste = attendu(await appel('GET', `/site/produits?q=${encodeURIComponent(prefixe)}`), 200).corps;
    assert.ok(liste.items.some((item: { slug: string }) => item.slug === slug));
    assert.ok(liste.categories.some((c: { id: string }) => c.id === ref.categorie));
    // Archiver le produit le retire du site.
    attendu(await appel('PATCH', `/produits/${ref.produit}`, jetonAdmin, { actif: false }), 200);
    attendu(await appel('GET', `/site/produits/${slug}`), 404);
    attendu(await appel('PATCH', `/produits/${ref.produit}`, jetonAdmin, { actif: true }), 200);
    attendu(await appel('PATCH', `/site-gestion/produits/${ref.produit}`, jetonAdmin, { slug, publie: true, affichage_prix: 'affiche', formats_publies: [ref.sac] }), 200);
    const avecPrix = attendu(await appel('GET', `/site/produits/${slug}`), 200).corps;
    assert.equal(avecPrix.formats[0].prix, '16000');
  });
});

describe('Demandes publiques', () => {
  it('enregistre une demande de devis une seule fois et notifie les commerciaux', async () => {
    const cle = randomUUID();
    const demande = { entreprise: `${prefixe} SARL`, lignes: [{ produit_id: ref.produit, format_id: ref.sac, quantite: '40' }] };
    const recu = attendu(await envoyer('devis', cle, demande), 201).corps;
    assert.deepEqual(Object.keys(recu), ['reference']);
    assert.equal(attendu(await envoyer('devis', cle, demande), 201).corps.reference, recu.reference);
    const devis = attendu(await appel('GET', '/devis?origine=site&taille_page=100', jetonAdmin), 200).corps.items.filter((d: { reference: string }) => d.reference === recu.reference);
    assert.equal(devis.length, 1);
    assert.equal(devis[0].statut, 'nouvelle');
    const notifications = attendu(await appel('GET', '/notifications', jetonAdmin), 200).corps.items;
    assert.ok(notifications.some((n: { libelle: string; lien: string }) => n.libelle.includes(recu.reference) && n.lien.startsWith('/ventes/devis/')));
  });

  it('refuse un produit non publié, le champ piège et un envoi trop rapide', async () => {
    const autre = attendu(await appel('POST', '/produits', jetonAdmin, { code: `${prefixe}-IN`, nom: `${prefixe} Interne`, categorie_id: ref.categorie, unite_stock: 'kg', activites: ['commercialisation'], stockable: true }), 201).corps._id;
    try {
      attendu(await envoyer('devis', randomUUID(), { lignes: [{ produit_id: autre, quantite: '1' }] }), 422);
    } finally {
      await mongoose.connection.db!.collection('formats_produits').deleteMany({ produit_id: new mongoose.Types.ObjectId(autre) });
      await mongoose.connection.db!.collection('produits').deleteOne({ _id: new mongoose.Types.ObjectId(autre) });
    }
    attendu(await envoyer('contact', randomUUID(), { sujet: 'Bonjour', message: 'Test', site_web: 'robot' }), 422);
    attendu(await appel('POST', '/site/contact', undefined, { nom: prefixe, email: 'a@example.test', commence_at: Date.now(), sujet: 'x', message: 'y' }, { 'Idempotency-Key': randomUUID() }), 422);
  });

  it('enregistre messages et collaborations une seule fois', async () => {
    const cle = randomUUID();
    const message = { sujet: 'Fourniture de sacs', message: 'Nous proposons des sacs tissés.', sous_type: 'fourniture' };
    const recu = attendu(await envoyer('collaboration', cle, message), 201).corps;
    assert.equal(attendu(await envoyer('collaboration', cle, message), 201).corps.reference, recu.reference);
    const messages = attendu(await appel('GET', '/site-gestion/messages?type=collaboration', jetonAdmin), 200).corps.items.filter((m: { reference: string }) => m.reference === recu.reference);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].sous_type, 'fourniture');
    assert.equal(messages[0].cle, undefined);
  });

  it('limite les envois par visiteur relayé par le serveur du site (clé partagée)', async () => {
    const ancienneCle = configuration.siteCleServeur;
    (configuration as { siteCleServeur: string | null }).siteCleServeur = 'cle-de-test-du-serveur-site';
    try {
      const relais = (client: string) => ({ 'X-Site-Cle': 'cle-de-test-du-serveur-site', 'X-Site-Client': client });
      for (let i = 0; i < 10; i += 1) attendu(await envoyer('contact', randomUUID(), { sujet: `Essai ${i}`, message: 'Limite' }, relais('203.0.113.7')), 201);
      attendu(await envoyer('contact', randomUUID(), { sujet: 'Essai 11', message: 'Limite' }, relais('203.0.113.7')), 429, 'trop_de_tentatives');
      // Un autre visiteur relayé n'est pas bloqué par le premier.
      attendu(await envoyer('contact', randomUUID(), { sujet: 'Autre visiteur', message: 'Limite' }, relais('203.0.113.8')), 201);
      // Une clé fausse ne permet pas d'usurper une autre adresse.
      attendu(await envoyer('contact', randomUUID(), { sujet: 'Clé fausse', message: 'Limite' }, { 'X-Site-Cle': 'fausse', 'X-Site-Client': '203.0.113.9' }), 201);
    } finally {
      (configuration as { siteCleServeur: string | null }).siteCleServeur = ancienneCle;
    }
  });
});

describe('Recherche et accueil', () => {
  it('trouve le produit et le devis, dans le périmètre de l’utilisateur', async () => {
    const resultats = attendu(await appel('GET', `/recherche?q=${encodeURIComponent(prefixe)}`, jetonAdmin), 200).corps.items;
    assert.ok(resultats.some((r: { type: string; lien: string }) => r.type === 'Produit' && r.lien === `/stock/produits/${ref.produit}`));
    assert.ok(resultats.some((r: { type: string }) => r.type === 'Devis'));
    const agent = attendu(await appel('GET', `/recherche?q=${encodeURIComponent(prefixe)}`, jetonAgent), 200).corps.items;
    assert.ok(!agent.some((r: { type: string }) => r.type === 'Devis'));
  });

  it('donne une vue globale et les opérations à traiter', async () => {
    const accueil = attendu(await appel('GET', '/accueil', jetonAdmin), 200).corps;
    for (const champ of ['argent_recu', 'argent_depense', 'reste_a_recevoir', 'reste_a_payer']) assert.match(accueil[champ], /^-?\d+(\.\d+)?$/, champ);
    assert.ok(accueil.a_traiter.some((e: { code: string; nombre: number }) => e.code === 'devis_nouveaux' && e.nombre >= 1));
    const agent = attendu(await appel('GET', '/accueil', jetonAgent), 200).corps;
    assert.ok(!agent.a_traiter.some((e: { code: string }) => e.code === 'devis_nouveaux'));
  });
});
