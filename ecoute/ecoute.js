// « Suivant » à la voix pendant la cuisine : tout se passe dans le téléphone, le son n'est ni envoyé ni gardé.
// Vosk (Apache 2.0) reconnaît une petite liste de mots ; chargé seulement si la personne allume l'écoute.
(function () {
  var ICI = document.currentScript.src.replace(/[^/]*$/, '');
  // ordres : les mots qui commandent ; autres : mots proches ou courants, pour ne pas les prendre pour un ordre
  var MOTS = {
    fr: { ordres: { 'suivant': 'suivant', 'étape suivante': 'suivant', 'suivante': 'suivant', 'étape suivant': 'suivant', 'retour': 'retour', 'répète': 'repete' },
      autres: ['ensuite', 'suite', 'suivi', 'vivant', 'avant', 'devant', 'enfant', 'maintenant', 'suis', 'rappelle', 'répondu', 'réponse', 'retourne', 'retourner', 'autour', 'tour', 'étape', 'petite', 'après', 'prêt', 'poivre', 'sale', 'sel', 'plat', 'huile', 'arrose'] },
    nl: { ordres: { 'volgende': 'suivant', 'volgende stap': 'suivant', 'terug': 'retour', 'herhaal': 'repete' },
      autres: ['volg', 'vol', 'genoeg', 'rug', 'kruiden', 'verhaal', 'halen', 'stap', 'dag', 'zout', 'peper', 'olie'] },
    de: { ordres: { 'weiter': 'suivant', 'nächster schritt': 'suivant', 'zurück': 'retour', 'wiederholen': 'repete' },
      autres: ['weil', 'leider', 'heiter', 'wieder', 'stück', 'weit', 'schritt', 'nächste', 'seite', 'salz', 'pfeffer', 'öl'] },
    en: { ordres: { 'next': 'suivant', 'next step': 'suivant', 'back': 'retour', 'repeat': 'repete' },
      autres: ['text', 'neck', 'step', 'bag', 'pack', 'black', 'complete', 'salt', 'pepper', 'oil'] }
  };
  function grammaire(l) { return JSON.stringify(Object.keys(MOTS[l].ordres).concat(MOTS[l].autres, '[unk]')); }
  // un ordre ne compte que s'il est dit seul : « suivant », pas « le jour suivant on ira… »
  function ordreDit(l, res) {
    var w = (res && res.result) || [];
    if (!w.length || !w.every(function (x) { return x.conf >= 0.5; })) return null;
    return MOTS[l].ordres[w.map(function (x) { return x.word; }).join(' ')] || null;
  }
  var dire = function () {}, voulu = false, langue = 'fr', tour = 0, modele = null, modeleLangue = '', attenteModele = null;
  var flux = null, ctx = null, source = null, noeud = null, reco = null;
  var enCours = 0, saute = false, dernier = 0;

  function charger(l) {
    if (attenteModele && modeleLangue === l) return attenteModele;
    if (modele) { try { modele.terminate(); } catch (e) {} modele = null; }
    modeleLangue = l;
    var p = new Promise(function (ok, ko) {
      if (window.Vosk) return ok();
      var s = document.createElement('script'); s.src = ICI + 'vosk.js'; s.onload = ok; s.onerror = function () { s.remove(); ko(new Error('vosk')); }; document.head.appendChild(s);
    }).then(function () {
      return new Promise(function (ok, ko) {
        var m = new window.Vosk.Model(ICI + l + '-1.tar.gz', -1);
        var fin = setTimeout(function () { m.terminate(); ko(new Error('lent')); }, 300000);
        m.on('load', function (e) { clearTimeout(fin); if (e.result) ok(m); else { m.terminate(); ko(new Error('modele')); } });
        m.on('error', function (e) { if (!m.ready) { clearTimeout(fin); m.terminate(); ko(new Error(e.error || 'modele')); } });
      });
    }).then(function (m) {
      if (modeleLangue !== l) { m.terminate(); throw new Error('langue'); }
      modele = m; return m;
    });
    attenteModele = p;
    p.catch(function () { if (attenteModele === p) { attenteModele = null; modeleLangue = ''; } });
    return p;
  }

  function couper() {
    tour++;
    if (noeud) { noeud.onaudioprocess = null; try { noeud.disconnect(); } catch (e) {} noeud = null; }
    if (source) { try { source.disconnect(); } catch (e) {} source = null; }
    if (flux) { flux.getTracks().forEach(function (t) { t.onended = null; t.stop(); }); flux = null; }
    if (ctx) { ctx.onstatechange = null; ctx.close().catch(function () {}); ctx = null; }
    if (reco) { try { reco.remove(); } catch (e) {} reco = null; }
  }

  function demarrer() {
    couper();
    var moi = tour, l = langue;
    if (document.visibilityState !== 'visible') return;
    dire({ etat: 'charge' });
    // le micro est demandé tout de suite, pendant le toucher de la personne
    var micro = navigator.mediaDevices.getUserMedia({ video: false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }).then(function (f) {
      if (moi !== tour) { f.getTracks().forEach(function (t) { t.stop(); }); throw new Error('arrete'); }
      flux = f; return f;
    }, function () { var x = new Error('micro'); x.refus = true; throw x; });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
    micro.then(function () { return charger(l); }).then(function (m) {
      if (moi !== tour) return;
      brancher(m, l, moi);
      dire({ etat: 'pret' });
    }).catch(function (e) {
      if (moi !== tour) return;
      couper(); voulu = false;
      dire({ etat: e.refus ? 'refus' : 'erreur' });
    });
  }

  function brancher(m, l, moi) {
    var sr = ctx.sampleRate, c = ctx;
    enCours = 0; saute = false;
    var r = reco = new m.KaldiRecognizer(sr, grammaire(l));
    r.setWords(true);
    r.on('partialresult', function () { enCours = Math.max(0, enCours - 1); });
    r.on('result', function (e) {
      enCours = Math.max(0, enCours - 1);
      if (moi !== tour) return;
      var o = ordreDit(l, e.result), t = Date.now();
      if (!o || t - dernier < 900) return;
      dernier = t;
      dire({ ordre: o });
    });
    r.on('error', function () { enCours = Math.max(0, enCours - 1); });
    source = c.createMediaStreamSource(flux);
    noeud = c.createScriptProcessor(4096, 1, 1);
    // le silence n'est pas analysé (batterie) : on garde juste la demi-seconde d'avant, pour le début du mot
    var avant = [], fond = 0.003, ouvert = 0, bloc = 4096 / sr, garder = Math.ceil(0.5 / bloc), tenir = Math.ceil(0.9 / bloc);
    noeud.onaudioprocess = function (ev) {
      if (moi !== tour) return;
      var d = new Float32Array(ev.inputBuffer.getChannelData(0)), s = 0;
      for (var i = 0; i < d.length; i++) s += d[i] * d[i];
      var n = Math.sqrt(s / d.length), fort = n > Math.max(0.0035, fond * 2.2);
      fond = n < fond ? fond * 0.7 + n * 0.3 : Math.min(0.05, fond * 1.01 + 0.00001);
      if (fort) ouvert = tenir;
      if (!ouvert) { avant.push(d); if (avant.length > garder) avant.shift(); return; }
      // téléphone trop lent : on laisse passer un morceau plutôt que de répondre avec dix secondes de retard
      if (enCours > 4 / bloc) saute = true; else if (enCours < 0.5 / bloc) saute = false;
      if (!saute) avant.concat([d]).forEach(function (x) { enCours++; r.acceptWaveformFloat(x, sr); });
      avant = [];
      if (!--ouvert) { enCours++; r.retrieveFinalResult(); }
    };
    source.connect(noeud); noeud.connect(c.destination);
    // appel téléphonique, autre appli qui prend le micro… : on reprend dès que possible
    c.onstatechange = function () { if (moi === tour && c.state !== 'running' && c.state !== 'closed') c.resume().catch(function () {}); };
    flux.getAudioTracks()[0].onended = function () { if (moi === tour && voulu) setTimeout(function () { if (moi === tour && voulu) demarrer(); }, 1000); };
  }

  document.addEventListener('visibilitychange', function () {
    if (!voulu) return;
    if (document.visibilityState === 'visible') demarrer(); else couper();
  });

  window.POPOCHE_ECOUTE = {
    regler: function (oui, l, repondre) {
      dire = repondre;
      l = MOTS[l] ? l : 'fr';
      if (!oui) { voulu = false; couper(); return; }
      if (voulu && l === langue) return;
      voulu = true; langue = l; demarrer();
    },
    essai: { mots: MOTS, grammaire: grammaire, ordre: ordreDit }
  };
})();
