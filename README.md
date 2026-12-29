# VPDK Aija — mājaslapa

Viena statiska lapa (`index.html`) Vidējās paaudzes deju kolektīvam **Aija**:
Aktuāli, Pasākumi, Jubilāri un Albumi. Darbojas bez servera un bez konta —
biedriem pietiek ar vienu saiti (piemēram, GitHub Pages).

## Kā labot saturu

Atver `index.html` un faila apakšā, `<script>` daļā, maini tikai masīvus
sadaļā **"SATURA LABOŠANA"**. Jauns ieraksts = viena rinda starp `{ }`,
atdalīta ar komatu. Piemēri jau ir komentāros pie katra masīva.

- **AKTUALI** — jaunumi: `{ datums: "2027-01-15", virsraksts: "...", teksts: "..." }`
  Rāda jaunākos pirmos.
- **PASAKUMI** — `{ datums: "2027-02-20", laiks: "18:00", nosaukums: "...", vieta: "...", teksts: "..." }`
  Rāda tikai gaidāmos pasākumus, tuvākos pirmos; pagājušie pazūd paši.
- **ALBUMI** — `{ nosaukums: "...", saite: "https://...", bilde: "https://...", teksts: "..." }`
  `bilde` nav obligāta; saite var būt uz Google Photos u. tml. albumu.
- **VARDADIENAS / DZIMSDIENAS** — `[diena, mēnesis, "Vārds"]`, piemēram `[14, 1, "Roberts"]`.
  Tuvākie 5 svētki un saraksts pa mēnešiem tiek aprēķināti automātiski.

Datumi jāraksta formātā `GGGG-MM-DD`. Pēc labošanas saglabā failu un
augšupielādē to tur, kur lapa publicēta (GitHub repozitorijā — commit/push).

## Piezīmes

- Galvenā bilde ir iestrādāta pašā failā (base64), tāpēc lapai pietiek ar vienu failu.
- Lapā ir `noindex`, lai meklētājprogrammas to nerādītu — tā paredzēta biedriem.
- Jubilāru saraksts: 28 vārda dienas un 26 dzimšanas dienas.
