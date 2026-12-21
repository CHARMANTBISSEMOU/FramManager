'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {answerFor,byId}=require('./guide-questions.cjs');
test('le guide explique où trouver le mail et comment confirmer sans renvoi',()=>{
 for (const question of ['Je n’ai pas reçu mon lien','Est-ce dans mes spams ?','Comment confirmer mon adresse ?']) {
  const r=answerFor(question);assert.equal(r.id,'verification');assert.match(r.answer,/Spam ou Indésirables/);
  assert.match(r.answer,/Vérifier mon adresse/);
 }
});
test('le guide distingue mot de passe, restauration et question inconnue',()=>{
 assert.equal(answerFor('Je veux réinitialiser mon mot de passe, je n’ai pas reçu le mail').id,'password');
 assert.equal(answerFor('Comment récupérer sur un autre téléphone ?').id,'backup');
 assert.equal(answerFor('Combien coûte un sac de maïs ?'),null);
 assert.equal(byId('autre'),null);
});
