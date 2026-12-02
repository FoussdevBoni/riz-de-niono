/**
 * Tests de la vente rapide et des rapports (docs/v2/06, 08 §9, 04 §2) : vente avec mise en sacs et paiement
 * en une transaction rejouable, puis chiffres des rapports sur une journée réservée à cette suite, et
 * résultat affiché seulement quand le coût des quantités vendues est suffisamment connu.
 * Base Atlas de tests V2 ; données préfixées « RAP-<suffixe> », supprimées à la fin.
 * Utilisation : npm run test:rapports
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

const suffixe = Date.now().toString(36).toUpperCase();
const prefixe = `RAP-${suffixe}`;
// Journée isolée des autres suites (qui datent leurs opérations de 2026).
const JOUR = `2031-0${1 + (Date.now() % 9)}-${String(10 + (Date.now() % 18)).padStart(2, '0')}`;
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

const rapport = async (type: string, jeton = jetonAdmin) => attendu(await appel('GET', `/rapports/${type}?du=${JOUR}&au=${JOUR}`, jeton), 200).corps.donnees;

async function stock(produitId: string): Promise<Map<string, string>> {
  const items = attendu(await appel('GET', `/stock?produit_id=${produitId}`, jetonAdmin), 200).corps.items as { format_libelle: string; quantite_presente: string }[];
  return new Map(items.map((item) => [item.format_libelle, item.quantite_presente]));
}

before(async () => {
  await connecterMongo(configuration.mongodbBaseTests);
  const { administrateur, limite } = await initialiserComptesTests();
  serveur = creerApplication().listen(0);
  urlApi = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api/v1`;
  jetonAdmin = await connecter(administrateur.email, administrateur.mot_de_passe);
  jetonAgent = await connecter(limite.email, limite.mot_de_passe);
  const creer = async (chemin: string, corps: unknown) => attendu(await appel('POST', chemin, jetonAdmin, corps), 201).corps._id as string;
  ref.categorie = await creer('/categories-produits', { code: `${prefixe}-CAT`, nom: `${prefixe} Riz` });
  const produit = (code: string) => creer('/produits', { code: `${prefixe}-${code}`, nom: `${prefixe} ${code}`, categorie_id: ref.categorie, unite_stock: 'kg', activites: ['commercialisation'], stockable: true });
  ref.connu = await produit('CONNU');
  ref.inconnu = await produit('INCONNU');
  ref.sac = await creer(`/produits/${ref.connu}/formats`, { libelle: 'Sac de 25 kg', contenance: '25', prix_vente: '13000' });
  // Stock de départ : 100 kg à 200 F/kg (coût connu) et 50 kg sans coût (inconnu, jamais zéro).
  attendu(await appel('POST', '/stock/initial', jetonAdmin, { date: JOUR, lignes: [{ produit_id: ref.connu, quantite: '100', cout_unitaire: '200' }, { produit_id: ref.inconnu, quantite: '50' }] }, { 'Idempotency-Key': randomUUID() }), 201);
});

after(async () => {
  serveur?.close();
  const base = mongoose.connection.db;
  if (base) {
    const produits = [ref.connu, ref.inconnu].filter(Boolean).map((id) => new mongoose.Types.ObjectId(id));
    const ventes = await base.collection('ventes').find({ 'lignes.produit_id': { $in: produits } }, { projection: { _id: 1, client_id: 1 } }).toArray();
    await base.collection('encaissements').deleteMany({ $or: [{ vente_id: { $in: ventes.map((v) => v._id) } }, { 'affectations.vente_id': { $in: ventes.map((v) => v._id) } }] });
    await base.collection('ventes').deleteMany({ _id: { $in: ventes.map((v) => v._id) } });
    await base.collection('clients').deleteMany({ nom: { $regex: `^${prefixe}` } });
    await base.collection('conditionnements').deleteMany({ produit_id: { $in: produits } });
    await base.collection('stocks_initiaux').deleteMany({ 'lignes.produit_id': { $in: produits } });
    await base.collection('mouvements_stock').deleteMany({ produit_id: { $in: produits } });
    await base.collection('stocks').deleteMany({ produit_id: { $in: produits } });
    await base.collection('formats_produits').deleteMany({ produit_id: { $in: produits } });
    await base.collection('produits').deleteMany({ _id: { $in: produits } });
    if (ref.categorie) await base.collection('categories_produits').deleteOne({ _id: new mongoose.Types.ObjectId(ref.categorie) });
  }
  await deconnecterMongo();
});

describe('Vente rapide', () => {
  it('met en sacs, vend et encaisse en une seule transaction rejouable', async () => {
    const cle = randomUUID();
    const corps = {
      nouveau_client: { nom: `${prefixe} Client comptoir`, telephone: '+22370000001' },
      date_vente: JOUR,
      lignes: [{ produit_id: ref.connu, format_id: ref.sac, quantite: '2', prix_unitaire: '13000', mise_en_sacs: {} }],
      paiement: { montant: '10000', mode: 'especes' },
    };
    const vente = attendu(await appel('POST', '/ventes/rapide', jetonAdmin, corps, { 'Idempotency-Key': cle }), 201).corps;
    assert.equal(vente.statut, 'validee');
    assert.equal(vente.montant_total, '26000');
    assert.equal(vente.montant_encaisse, '10000');
    ref.vente = vente._id;
    ref.client = vente.client_id;
    // Reprise après coupure : aucun doublon de vente, de client ni de paiement.
    const reprise = attendu(await appel('POST', '/ventes/rapide', jetonAdmin, corps, { 'Idempotency-Key': cle }), 201).corps;
    assert.equal(reprise._id, vente._id);
    const quantites = await stock(ref.connu);
    assert.equal(Number(quantites.get('Sac de 25 kg') ?? '0'), 0);
    assert.equal(Number([...quantites.entries()].find(([libelle]) => libelle !== 'Sac de 25 kg')?.[1]), 50);
    // Stock insuffisant : rien n'est enregistré.
    attendu(
      await appel('POST', '/ventes/rapide', jetonAdmin, { ...corps, lignes: [{ ...corps.lignes[0], quantite: '10' }] }, { 'Idempotency-Key': randomUUID() }),
      409,
    );
    assert.equal(Number((await stock(ref.connu)).get('Sac de 25 kg') ?? '0'), 0);
  });
});

describe('Rapports', () => {
  it('réserve les rapports aux utilisateurs habilités et contrôle la période', async () => {
    assert.ok(attendu(await appel('GET', '/rapports', jetonAdmin), 200).corps.items.includes('resultat'));
    attendu(await appel('GET', `/rapports/ventes?du=${JOUR}&au=${JOUR}`, jetonAgent), 403);
    attendu(await appel('GET', '/rapports/inconnu', jetonAdmin), 404);
    attendu(await appel('GET', '/rapports/ventes?du=2031-02-10&au=2031-02-01', jetonAdmin), 422);
    attendu(await appel('GET', '/rapports/ventes?du=2020-01-01&au=2031-02-01', jetonAdmin), 422);
  });

  it('chiffre les ventes, l’argent reçu et les sommes dues sans les confondre', async () => {
    const ventes = await rapport('ventes');
    const ligne = ventes.par_produit.find((l: { produit_id: string; format: string }) => l.produit_id === ref.connu && l.format === 'Sac de 25 kg');
    assert.deepEqual([ligne.quantite, ligne.montant], ['2', '26000']);
    assert.ok(ventes.par_client.some((c: { client_id: string; montant: string }) => c.client_id === ref.client && c.montant === '26000'));
    const argent = await rapport('argent');
    assert.ok(Number(argent.entrees.total) >= 10000);
    const creances = await rapport('creances');
    assert.ok(creances.a_recevoir.clients.some((c: { client_id: string; montant: string }) => c.client_id === ref.client && c.montant === '16000'));
  });

  it('présente le stock par format avec la part sans coût connu', async () => {
    const stocks = await rapport('stocks');
    const inconnu = stocks.lignes.find((l: { produit_id: string }) => l.produit_id === ref.inconnu);
    assert.equal(inconnu.quantite_cout_inconnu, '50');
    assert.equal(inconnu.valeur_connue, '0');
    assert.ok(stocks.part_cout_inconnu > 0);
  });

  it('n’affiche le résultat que si le coût des quantités vendues est connu à 95 %', async () => {
    const fiable = await rapport('resultat');
    assert.equal(fiable.ventes_nettes, '26000');
    assert.equal(fiable.cout_des_ventes, '10000');
    assert.equal(fiable.fiabilite.fiable, true);
    assert.equal(fiable.marge_brute, '16000');
    // 10 kg vendus sans coût connu sur 60 kg : 16,7 % inconnus, le résultat n'est plus présenté.
    attendu(
      await appel('POST', '/ventes/rapide', jetonAdmin, { client_id: ref.client, date_vente: JOUR, lignes: [{ produit_id: ref.inconnu, quantite: '10', prix_unitaire: '500' }] }, { 'Idempotency-Key': randomUUID() }),
      201,
    );
    const incomplet = await rapport('resultat');
    assert.equal(incomplet.ventes_nettes, '31000');
    assert.equal(incomplet.fiabilite.fiable, false);
    assert.equal(incomplet.fiabilite.part_cout_inconnu, 16.7);
    assert.equal(incomplet.marge_brute, null);
    assert.equal(incomplet.resultat, null);
  });
});
