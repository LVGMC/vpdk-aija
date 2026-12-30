# VPDK „Aija” — kolektīva iekšējais portāls

Vidējās paaudzes deju kolektīva **Aija** iekšējās lietošanas mājaslapa:
jaunumi, pasākumu kalendārs ar dalības atzīmēšanu, jubilāri, fotoalbumi,
biedru saraksts un administrēšanas panelis. Saturu administrators maina
pašā lapā — kods nav jālabo.

**Lapa:** https://lvgmc.github.io/vpdk-aija/

## Kā tas darbojas

- **Frontend** — statiska lapa GitHub Pages (`index.html`, `assets/`).
- **Backend** — [Supabase](https://supabase.com): autentifikācija (e-pasts + parole),
  PostgreSQL datubāze un privāta fotogrāfiju krātuve (Storage).
- **Lomas** — apmeklētājs (saturu neredz), kolektīva biedrs (skatās, atzīmē dalību),
  administrators (pilna satura un lietotāju pārvaldība). Tiesības pārbauda
  datubāze ar Row Level Security, nevis tikai paslēptas pogas.

## Uzstādīšana (vienreizēja)

Detalizēti soli pa solim: **[docs/UZSTADISANA.md](docs/UZSTADISANA.md)**.
Īsumā:

1. Izveido Supabase projektu.
2. SQL Editor palaid `supabase/schema.sql` (tabulas, tiesības, krātuve un
   esošais jubilāru saraksts — 28 vārda dienas un 26 dzimšanas dienas).
3. Izveido pirmo lietotāju un iecel viņu par administratoru (SQL piemērs
   `schema.sql` beigās).
4. `assets/config.js` ieraksti Supabase Project URL un anon public key.
5. Biedrus uzaicini Supabase panelī (Authentication → Invite user), pēc tam
   portāla administrēšanas panelī piešķir viņiem biedra lomu.

Kamēr `assets/config.js` nav aizpildīts, lapa rāda uzstādīšanas norādes un
esošo jubilāru sarakstu.

## Failu struktūra

```
index.html              lapas karkass
assets/styles.css       dizains (arī tumšais režīms, mobilā versija)
assets/app.js           visa portāla loģika
assets/config.js        Supabase adrese un anon atslēga (aizpildāma)
supabase/schema.sql     datubāzes shēma, RLS politikas, Storage, sākuma dati
docs/UZSTADISANA.md     uzstādīšanas un lietošanas instrukcija
```

## Drošība

- Paroles un `service_role` atslēga nekad netiek liktas kodā vai repozitorijā.
- `anon` atslēga `config.js` ir paredzēta pārlūkam — datus sargā RLS.
- Fotogrāfijas un pielikumi glabājas privātā Storage bucket un tiek rādīti
  ar īslaicīgām parakstītām saitēm tikai ielogojušamies biedriem.
- Repo­zitorijs ir publisks: redzams ir kods un jubilāru sākuma saraksts,
  bet portāla saturs bez konta nav pieejams.
