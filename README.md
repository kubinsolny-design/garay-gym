# Rezervace osobních tréninků v Garay Gymu

## Zkušební provoz na počítači

Rozbalte archiv a ve vzniklé složce spusťte `node demo.mjs` v Node.js 24. Otevřete http://127.0.0.1:4177/. Zkušební termíny a nově zadané rezervace jsou uložené v souboru `demo.db`. Demo naslouchá na místní adrese. Pro zkoušení použijte smyšlené údaje.

V patičce webu je **Přístup pro trenéry**. Vyberte trenéra a přihlaste se zkušebním heslem.

| Trenér | Zkušební heslo |
| --- | --- |
| Jan Garay | `Garay-demo-Jan-2026` |
| Adam Míček | `Garay-demo-Adam-2026` |

Trenér vypíše čas v Havířově a vidí své volné termíny i rezervace s kontaktem na návštěvníka. Rozpis používá hodinové tréninky. Zrušení rezervace uvolní termín. Pokud ji ruší trenér, kontaktuje návštěvníka ručně.

Po rezervaci web zobrazí termín a soukromý odkaz na zrušení. Systém neposílá e-maily a nepřijímá platby. Před nasazením potvrďte s trenéry délku tréninku a domluvte postup pro potvrzování a rušení termínů.

## Příprava nasazení na Vercelu

Obsah stránek je ve složce `site`. Společnou hlavičku a patičku sestavuje `node build.mjs`, který vygeneruje stránky do složky `public`.

Projekt používá složku `public` pro stránky a `api` pro rezervační funkci. Před publikováním připojte databázi Turso a nastavte v projektu následující proměnné prostředí.

- `TURSO_DATABASE_URL` a `TURSO_AUTH_TOKEN` pro databázi s právem zápisu.
- `BOOKING_SESSION_SECRET` s náhodným tajemstvím o délce alespoň 32 znaků.
- `BOOKING_JAN_PASSWORD` a `BOOKING_ADAM_PASSWORD` se dvěma různými náhodnými hesly o délce alespoň 16 znaků. Předejte je soukromě příslušným trenérům.

Cloud používá samostatnou databázi a začíná s prázdným rozpisem. Zkušební data ani demo hesla se do něj nepřenášejí. Funkce založí potřebné tabulky při prvním spuštění. Pro kontakt využívá jméno a e-mail z formuláře. Před skutečným provozem upravte informace o zpracování údajů podle nastavení posilovny.
