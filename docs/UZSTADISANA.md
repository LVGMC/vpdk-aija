# VPDK „Aija” portāla uzstādīšana

Šī instrukcija soli pa solim paskaidro, kā palaist kolektīva iekšējo portālu.
Tehniskas zināšanas nav vajadzīgas — pietiek uzmanīgi sekot soļiem. Visa
uzstādīšana aizņem apmēram 15–20 minūtes un neko nemaksā.

## Kas tas ir

Portāls sastāv no divām daļām:

| Daļa | Kur dzīvo | Ko dara |
| --- | --- | --- |
| Mājaslapa (frontend) | GitHub Pages — <https://lvgmc.github.io/vpdk-aija/> | Tas, ko redz dejotāji pārlūkā: sākumlapa, jaunumi, pasākumi, jubilāri, albumi, biedri, Admin panelis. |
| Datubāze un konti (backend) | Supabase (bezmaksas plāns) | Glabā visus datus, lietotāju kontus un paroles, fotogrāfijas un pielikumus. Pārbauda, kurš ko drīkst redzēt un mainīt. |

Svarīgi saprast: mājaslapas kods GitHub ir tikai „vitrīna”. Viss saturs —
jaunumi, pasākumi, biedru kontakti, fotogrāfijas — glabājas Supabase un ir
pieejams tikai ielogotiem kolektīva biedriem. Tiesības pārbauda pati
datubāze, tāpēc parasts biedrs nevar mainīt saturu pat tad, ja viņš mēģina
apiet mājaslapu.

Lietotāju lomas:

- **Apmeklētājs (visitor)** — tikko izveidots konts. Saturu neredz, kamēr
  administrators nepiešķir lomu.
- **Biedrs (member)** — redz visu saturu, var atzīmēt dalību pasākumos.
- **Administrators (admin)** — var pievienot, labot un dzēst visu saturu,
  pārvaldīt lietotājus un iestatījumus.

---

## Solis 1. Izveido Supabase projektu

1. Atver <https://supabase.com> un reģistrējies (var ar GitHub kontu).
2. Nospied **New project**.
3. Aizpildi:
   - **Name:** `vpdk-aija`
   - **Database Password:** izdomā garu paroli un **saglabā to drošā vietā**
     (piemēram, paroļu pārvaldniekā). Tā būs vajadzīga reti, bet bez tās
     datubāzi nevarēs atjaunot.
   - **Region:** izvēlies Eiropas reģionu, piemēram, **Central EU (Frankfurt)**
     vai **West EU (Ireland)** — tā lapa strādās ātrāk.
4. Nospied **Create new project** un pagaidi 1–2 minūtes, kamēr projekts
   tiek sagatavots.

## Solis 2. Izveido datubāzes tabulas

1. Supabase projektā kreisajā izvēlnē atver **SQL Editor**.
2. Nospied **New query**.
3. Atver šī repozitorija failu [`supabase/schema.sql`](../supabase/schema.sql),
   nokopē **visu** tā saturu un ielīmē SQL Editor logā.
4. Nospied **Run** (vai Ctrl+Enter).

Rezultātā jāparādās ziņojumam, ka vaicājums izpildīts veiksmīgi. Tiek
izveidotas visas tabulas, tiesību noteikumi, privātā failu glabātuve
`media` un ielādēts esošais jubilāru saraksts (28 vārda dienas un
26 dzimšanas dienas). Skriptu drīkst palaist arī atkārtoti — dati
nedublēsies un nekas netiks izdzēsts.

## Solis 3. Iestatījumi ielogošanās sistēmai

Supabase kreisajā izvēlnē atver **Authentication** un pārbaudi šos
iestatījumus:

1. **Authentication → Sign In / Providers → Email:**
   - **Allow new users to sign up** — **izslēgts (off)**. Tas nozīmē, ka
     svešinieki paši nevar izveidot kontu; kontus veido tikai administrators
     ar uzaicinājumu.
   - **Confirm email** — ieslēgts, lai jaunie lietotāji apstiprina savu
     e-pastu.
2. **Authentication → URL Configuration:**
   - **Site URL:** `https://lvgmc.github.io/vpdk-aija/`
   - **Redirect URLs:** pievieno `https://lvgmc.github.io/vpdk-aija/**`

   Bez šī uzaicinājumu un paroles atjaunošanas saites e-pastos nevedīs uz
   portālu.

## Solis 4. Izveido pirmo lietotāju un iecel viņu par administratoru

1. **Authentication → Users → Add user → Create new user** (vai **Invite
   user**, ja vēlies sūtīt uzaicinājumu uz e-pastu).
2. Ieraksti administratora e-pastu un paroli. Ja veido lietotāju pats,
   atzīmē **Auto Confirm User**, lai nav jāapstiprina e-pasts.
3. Atver **SQL Editor → New query** un palaid šo komandu, ierakstot
   īsto e-pastu:

   ```sql
   update public.profiles set role = 'admin' where email = 'tavs@epasts.lv';
   ```

Tagad šis lietotājs portālā redzēs Admin paneli un varēs pārvaldīt visu
saturu un pārējos lietotājus.

## Solis 5. Savieno mājaslapu ar Supabase

Mājaslapai jāzina, kur atrodas datubāze. To norāda failā
`assets/config.js`.

1. Supabase projektā atver **Project Settings → API**.
2. Nokopē divas vērtības:
   - **Project URL** (izskatās pēc `https://xxxxxxxx.supabase.co`)
   - **anon public** atslēgu (Project API keys sadaļā)
3. Failā `assets/config.js` ieraksti tās šādi:

   ```js
   window.VPDK_CONFIG = {
     SUPABASE_URL: "https://xxxxxxxx.supabase.co",
     SUPABASE_ANON_KEY: "šeit-ielīmē-anon-public-atslēgu"
   };
   ```

4. Saglabā izmaiņas repozitorijā (commit un push) — vai vienkārši palūdz
   Strapsim to izdarīt, iedodot abas vērtības.

> **Brīdinājums par atslēgām.** `anon public` atslēga ir paredzēta
> mājaslapai — tā viena pati neko neatver, jo datubāze katru pieprasījumu
> pārbauda pēc lietotāja lomas. Turpretī **`service_role` atslēga apiet
> visas tiesību pārbaudes** — to nekad neliec mājaslapas kodā,
> repozitorijā un nesūti citiem. Tā paliek tikai Supabase iestatījumos.

## Solis 6. Pārbaudi GitHub Pages

1. GitHub repozitorijā `LVGMC/vpdk-aija` atver **Settings → Pages**.
2. Pārliecinies, ka **Source** ir **Deploy from a branch**, zaru (branch)
   izvēlēts **main** un mape **/ (root)**.
3. Pēc dažām minūtēm atver <https://lvgmc.github.io/vpdk-aija/> — jāparādās
   portāla ielogošanās lapai.

## Solis 7. Uzaicini kolektīva biedrus

Katram dejotājam kontu veido administrators:

1. Supabase: **Authentication → Users → Add user → Invite user** — ieraksti
   biedra e-pastu. Viņš saņems e-pastu ar saiti, kurā pats izvēlēsies paroli.
2. Kad biedrs ir reģistrējies, portāla **Admin panelī → Lietotāji** piešķir
   viņam lomu **member** (vai **admin**, ja viņš arī pārvaldīs saturu).

Svarīgi: katrs jauns lietotājs sāk kā **visitor** un saturu neredz, kamēr
administrators nepiešķir lomu. Ja biedrs sūdzas, ka pēc ielogošanās neko
neredz, vispirms pārbaudi viņa lomu Admin panelī.

---

## Ikdienas lietošana

- **Biedri** ielogojas ar e-pastu un paroli, apskata jaunumus, kalendāru,
  jubilārus, albumus un biedru sarakstu, atzīmē dalību pasākumos
  („Piedalīšos / Nepiedalīšos / Vēl nezinu”).
- **Administrators** visu saturu pārvalda Admin panelī — jaunumus,
  pasākumus, jubilārus, albumus, biedrus, lietotājus un iestatījumus.
  Kods nav jāaiztiek.
- Ja lietotājs vairs nav kolektīvā, Admin panelī deaktivizē viņa kontu —
  viņš uzreiz zaudēs piekļuvi saturam.

## Rezerves kopijas

- Portāla **Admin panelī** ir datu eksports JSON formātā — laiku pa laikam
  (piemēram, reizi mēnesī vai pirms lielām izmaiņām) lejupielādē to un
  saglabā drošā vietā.
- Supabase bezmaksas plānā automātiskas datubāzes rezerves kopijas nav
  iekļautas, tāpēc JSON eksports ir galvenā aizsardzība pret datu zudumu.
  Fotogrāfijas glabājas Supabase Storage — svarīgākos albumus vērts turēt
  arī savā datorā vai mākoņkrātuvē.

## Ja aizmirsta paroli

- Ielogošanās lapā nospied **„Aizmirsu paroli”** un ieraksti savu e-pastu —
  atnāks saite jaunas paroles izvēlei. Saite darbojas tikai tad, ja
  3. solī ir pareizi norādīts Site URL un Redirect URLs.
- Ja e-pasts neatnāk, pārbaudi mēstuļu (spam) mapi. Administrators var
  nosūtīt paroles atjaunošanu arī no Supabase: **Authentication → Users** →
  lietotājs → **Send password recovery**.

## Drošības piezīme par publisko repozitoriju

GitHub repozitorijs `LVGMC/vpdk-aija` pašlaik ir **publisks**. Tas nozīmē,
ka mājaslapas kods un jubilāru sākuma saraksts failā `supabase/schema.sql`
ir redzami ikvienam internetā. Viss pārējais saturs — jaunumi, pasākumi,
biedru telefoni un e-pasti, fotogrāfijas — glabājas Supabase un bez konta
nav pieejami.

Ja gribas slēpt arī kodu un jubilāru sarakstu, repozitoriju var padarīt
privātu (**Settings → General → Danger Zone → Change visibility**), bet tad
GitHub Pages bezmaksas plānā vairs nedarbosies — mājaslapai vajadzētu citu
mitināšanu. Kamēr sarakstā ir tikai vārdi un datumi bez uzvārdiem un
kontaktiem, publisks repozitorijs ir pieņemams risinājums.

## Pārbaudes saraksts pēc uzstādīšanas

- [ ] Supabase projekts izveidots Eiropas reģionā, datubāzes parole saglabāta.
- [ ] `supabase/schema.sql` palaists SQL Editor bez kļūdām.
- [ ] Publiska reģistrācija izslēgta (**Allow new users to sign up = off**).
- [ ] Site URL un Redirect URLs norādīti uz `https://lvgmc.github.io/vpdk-aija/`.
- [ ] Pirmais lietotājs izveidots un ar SQL iecelts par administratoru.
- [ ] `assets/config.js` ierakstīti Project URL un anon public atslēga;
      `service_role` atslēga nekur nav publicēta.
- [ ] <https://lvgmc.github.io/vpdk-aija/> atveras un administrators var
      ielogoties.
- [ ] Admin panelī redzamas sadaļas un jubilāru saraksts (54 ieraksti).
- [ ] Tests: izveidots parasta biedra konts, piešķirta loma `member`,
      biedrs redz saturu, bet neredz Admin paneli.
- [ ] Tests: lietotājs ar lomu `visitor` saturu neredz.
