/* ============================================================
   buehne.js: Bühnenlicht auf der Startseite
   Stand: 24.12.2026

   1. Scheinwerfer im Kopfbereich zeichnen und langsam schwenken.
      Sie folgen der Maus ein wenig.
   2. Licht bei den Referenzen angehen lassen, sobald man hinscrollt.
   3. Lichtpult: drei Farbstimmungen, dazu Licht anhalten.
   4. Konfetti, wenn eine Anfrage angekommen ist (formular.js meldet
      das mit dem Ereignis "anfrage-gesendet").

   Alle Inhalte stehen im HTML. Ohne JavaScript fehlt nur das Licht.
   Wer am Gerät "Bewegung reduzieren" eingestellt hat, bekommt ein
   stehendes Bild.
   ============================================================ */
(function () {
  "use strict";

  var held = document.querySelector(".held");
  var licht = document.querySelector(".licht");
  var ruhe = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!held || !licht) return;

  var alle = function (wahl, wurzel) { return Array.prototype.slice.call((wurzel || document).querySelectorAll(wahl)); };

  /* ---------- 1. Scheinwerfer ---------- */

  /* x: Platz der Lampe, z: Ziel auf dem Boden, r: Breite des Lichtkegels,
     s: wie weit er schwenkt, v: wie weit vorn er auf der Bühne landet.
     Alles als Anteil der Breite, v als Anteil der Bühnentiefe. */
  var BREIT = [
    { x: 0.09, z: 0.55, r: 0.18, s: 0.03, v: 0.68 },
    { x: 0.52, z: 0.2, r: 0.22, s: 0.02, v: 0.55 },
    { x: 0.94, z: 0.83, r: 0.15, s: 0.035, v: 0.32 }
  ];
  var SCHMAL = [
    { x: 0.12, z: 0.72, r: 0.4, s: 0.03, v: 0.65 },
    { x: 0.5, z: 0.14, r: 0.38, s: 0.03, v: 0.5 },
    { x: 0.88, z: 0.94, r: 0.32, s: 0.03, v: 0.35 }
  ];
  var SCHICHTEN = [1, 0.8, 0.58, 0.34];
  var HINTEN = [0.22, 0.38, 0.66, 0.8];

  var teile = {
    wand: licht.querySelector(".wand"),
    boden: licht.querySelector(".boden"),
    dielen: licht.querySelector(".dielen"),
    strahler: alle(".strahler", licht).map(function (g) {
      return { schichten: alle("path", g), fleck: g.querySelector("ellipse") };
    }),
    lampen: alle(".lampe-vorn", licht),
    hinten: alle(".strahl-hinten", licht),
    lampenHinten: alle(".lampe-hinten", licht)
  };

  var breite = 0, hoehe = 0;
  var zeiger = null;
  var zug = [0, 0, 0];
  var uhr = 0;

  function messen() {
    breite = held.clientWidth;
    hoehe = held.clientHeight;
    if (!breite || !hoehe) return;
    var tiefe = breite <= 900 ? 140 : 210;
    var horizont = hoehe - tiefe;
    licht.setAttribute("viewBox", "0 0 " + breite + " " + hoehe);
    teile.wand.setAttribute("height", horizont);
    teile.boden.setAttribute("y", horizont);
    teile.boden.setAttribute("height", tiefe);
    var d = "";
    for (var i = -10; i <= 10; i++) {
      d += "M" + (breite / 2 + i * breite / 9 * 0.545) + " " + horizont + "L" + (breite / 2 + i * breite / 9) + " " + hoehe;
    }
    [0.1, 0.26, 0.5, 0.82].forEach(function (t) { d += "M0 " + (horizont + tiefe * t) + "H" + breite; });
    teile.dielen.setAttribute("d", d);
    zeichnen();
  }

  function f(zahl) { return zahl.toFixed(1); }

  function zeichnen() {
    if (!breite) return;
    var schmal = breite <= 900;
    var tiefe = schmal ? 140 : 210;
    var horizont = hoehe - tiefe;

    (schmal ? SCHMAL : BREIT).forEach(function (l, i) {
      var rx = breite * l.r;
      var ry = Math.max(20, rx * 0.2);
      var unten = horizont + tiefe * l.v;
      var ziel = zeiger === null ? 0 : (zeiger - 0.5) * l.s * 4;
      zug[i] += (ziel - zug[i]) * 0.06;
      var lx = l.x * breite, ly = 108;
      var tx = (l.z + l.s * Math.sin(uhr * (0.42 + i * 0.09) + i * 2.1) + zug[i]) * breite;
      var w = Math.atan2(tx - lx, unten - ly);
      var ox = lx + Math.sin(w) * 44, oy = ly + Math.cos(w) * 44;
      var qx = Math.cos(w) * 20, qy = -Math.sin(w) * 20;

      teile.strahler[i].schichten.forEach(function (p, n) {
        var m = SCHICHTEN[n], a = rx * m, b = ry * m;
        p.setAttribute("d", "M" + f(ox - qx * m) + " " + f(oy - qy * m) + "L" + f(tx - a) + " " + f(unten) +
          "A" + f(a) + " " + f(b) + " 0 0 0 " + f(tx + a) + " " + f(unten) + "L" + f(ox + qx * m) + " " + f(oy + qy * m) + "Z");
      });
      var fleck = teile.strahler[i].fleck;
      fleck.setAttribute("cx", f(tx));
      fleck.setAttribute("cy", f(unten));
      fleck.setAttribute("rx", f(rx * 1.14));
      fleck.setAttribute("ry", f(ry * 1.14));
      teile.lampen[i].setAttribute("transform", "translate(" + f(lx) + " " + ly + ") rotate(" + f(-w * 180 / Math.PI) + ")");
    });

    HINTEN.forEach(function (x, i) {
      var lx = x * breite, ly = 138, r = Math.max(26, breite * 0.045);
      var tx = lx + (0.05 * Math.sin(uhr * 0.3 + i * 1.7) + zug[1] * 0.4) * breite;
      var unten = horizont + 6;
      var w = Math.atan2(tx - lx, unten - ly);
      var ox = lx + Math.sin(w) * 21, oy = ly + Math.cos(w) * 21;
      teile.hinten[i].setAttribute("d", "M" + f(ox - 9) + " " + f(oy) + "L" + f(tx - r) + " " + unten +
        "A" + f(r) + " " + f(r * 0.14) + " 0 0 0 " + f(tx + r) + " " + unten + "L" + f(ox + 9) + " " + f(oy) + "Z");
      teile.lampenHinten[i].setAttribute("transform", "translate(" + f(lx) + " " + ly + ") rotate(" + f(-w * 180 / Math.PI) + ") scale(0.48)");
    });
  }

  /* Bewegt sich nur, solange der Kopfbereich zu sehen ist. */
  var an = true, sichtbar = true, bild = 0, vorher = null;

  function schritt(jetzt) {
    if (vorher !== null) uhr += Math.min(60, jetzt - vorher) / 1000;
    vorher = jetzt;
    zeichnen();
    bild = window.requestAnimationFrame(schritt);
  }

  function laufen() {
    window.cancelAnimationFrame(bild);
    vorher = null;
    if (an && sichtbar && !ruhe.matches) bild = window.requestAnimationFrame(schritt);
  }

  held.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;
    var r = held.getBoundingClientRect();
    zeiger = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  });
  held.addEventListener("pointerleave", function () { zeiger = null; });
  if (ruhe.addEventListener) ruhe.addEventListener("change", laufen);

  messen();
  if (window.ResizeObserver) new ResizeObserver(messen).observe(held);
  else window.addEventListener("resize", messen);

  /* Die Scheinwerfer gehen beim Laden nacheinander an. */
  if (!ruhe.matches && licht.animate) {
    alle(".strahler", licht).forEach(function (g, i) {
      g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120 + i * 260, easing: "ease-out", fill: "backwards" });
    });
  }
  licht.classList.add("bereit");

  /* ---------- 2. Licht bei den Referenzen ---------- */

  if (window.IntersectionObserver) {
    new IntersectionObserver(function (e) {
      sichtbar = e[e.length - 1].isIntersecting;
      laufen();
    }).observe(held);

    if (!ruhe.matches) {
      var waechter = new IntersectionObserver(function (eintraege) {
        eintraege.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.setAttribute("data-licht", "an");
          waechter.unobserve(e.target);
        });
      }, { threshold: 0.25 });
      alle("[data-licht]").forEach(function (t) {
        if (t.getBoundingClientRect().top <= window.innerHeight) return;
        t.setAttribute("data-licht", "aus");
        waechter.observe(t);
      });
    }
  }
  laufen();

  /* ---------- 3. Lichtpult ---------- */

  var tasten = alle("[data-taste]");
  tasten.forEach(function (taste) {
    taste.addEventListener("click", function () {
      document.documentElement.setAttribute("data-stimmung", taste.getAttribute("data-taste"));
      tasten.forEach(function (t) { t.setAttribute("aria-pressed", String(t === taste)); });
    });
  });

  var halt = document.querySelector(".halt");
  if (halt) {
    halt.addEventListener("click", function () {
      an = !an;
      halt.textContent = an ? "Licht anhalten" : "Licht bewegen";
      laufen();
    });
  }

  /* ---------- 4. Konfetti ---------- */

  document.addEventListener("anfrage-gesendet", function () {
    var ort = document.querySelector(".konfetti");
    if (!ort || ruhe.matches) return;
    var farben = ["var(--nebel)", "var(--licht-1)", "var(--licht-3)", "var(--licht-4)"];
    for (var i = 0; i < 40; i++) {
      var s = document.createElement("span");
      s.style.width = 8 + (i % 3) * 4 + "px";
      s.style.background = farben[i % 4];
      s.style.animationDuration = 1.1 + (i % 5) * 0.18 + "s";
      s.style.setProperty("--dx", Math.round(Math.sin(i * 2.4) * (120 + (i * 37) % 200)) + "px");
      s.style.setProperty("--dy", (-60 - (i * 53) % 260 + (i % 2) * 220) + "px");
      s.style.setProperty("--dr", ((i * 97) % 720 - 360) + "deg");
      ort.appendChild(s);
    }
    window.setTimeout(function () { ort.textContent = ""; }, 2500);
  });
})();
