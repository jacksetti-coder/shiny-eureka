# PhytoLog v0.2.1 — archivio familiare e libreria botanica

**Prima di sovrascrivere v0.1:** aprire Backup ed esportare JSON da ciascun browser/dispositivo usato. Non caricare i backup su GitHub. Gli ID delle piante vengono preservati (quindi anche i vecchi QR) se si usa lo stesso indirizzo GitHub Pages.

## Configurazione (una sola volta)

**Stato 20 dicembre 2026:** il progetto dedicato PhytoLog è attivo (Francoforte), lo schema SQL è già applicato e `cloud-config.js` contiene esclusivamente URL e chiave pubblicabile. Non ripetere i punti 1, 2 e 5. I due utenti Auth sono stati creati e autorizzati. Non ripetere i punti 3–4 per gli account già presenti. Il collaudo delle regole di accesso per entrambi è riuscito con una transazione annullata; non sono stati aggiunti dati fittizi al database.

1. Creare un progetto dedicato su https://supabase.com/dashboard (scegliere piano gratuito se disponibile e regione UE; conservare la password del database privatamente). Non inserire mai password o chiavi `secret`/`service_role` nel codice pubblico.
2. In SQL Editor, eseguire il contenuto di `family-schema.sql` (una volta, progetto nuovo). Le tabelle hanno RLS, la scrittura è concessa soltanto tramite una funzione che verifica l'utente e impedisce sovrascritture concorrenti.
3. In Authentication > Users, creare due utenti confermati con email e password individuali forti. Non condividere le password in chat. Disattivare nuove registrazioni pubbliche nelle impostazioni Auth. L'app non espone registrazione o recupero password: il titolare gestisce gli account dalla dashboard.
4. Copiare gli UID dei due utenti dalla dashboard Auth e, in SQL Editor, eseguire il comando commentato alla fine di `family-schema.sql`, sostituendo gli UID e i due nomi visualizzati. Nessun altro account ha accesso, nemmeno se esistesse in Auth. Entrambi i membri hanno lo stesso accesso in lettura e scrittura all'archivio.
5. Dal pannello Connect / Project settings > API Keys copiare l'URL del progetto `https://…supabase.co` e **solo** la Publishable key `sb_publishable_…` in `cloud-config.js`. Il progetto URL e la chiave pubblicabile non sono segreti: l'accesso è determinato da Auth, autorizzazioni e RLS.
6. Pubblicare tutti i file della cartella app nella radice di `shiny-eureka`, branch main (sostituire quelli v0.1). `family-schema.sql` è per il SQL Editor e può rimanere fuori da GitHub. Attendere il deploy Pages e ricaricare il sito. Accedere sui due telefoni, poi provare con dati fittizi prima di registrare quelli reali.
7. Solo dopo un test riuscito, scegliere Backup > Importa dati v0.1 da questo browser oppure importare il JSON. I record con ID già presenti vengono ignorati; i dati originali restano sul dispositivo. Ripetere per eventuali altri dispositivi senza sovrascrivere i record già importati.

## Funzionamento
- La pagina Piante rileva nuovi dati ogni 15 secondi mentre è visibile; nelle schede premere Aggiorna archivio quando necessario. Un conflitto di revisione rifiuta il salvataggio, aggiorna l'archivio e chiede di ripetere l'operazione; non sovrascrive i dati più recenti. L'autore è registrato dall'app con il nome del membro autenticato (i dati importati senza autore sono indicati come tali); non è un audit log immodificabile.
- Connessione online necessaria per leggere e modificare l'archivio condiviso. L'app non conserva una copia locale dei dati cloud. Conserva soltanto il token di sessione nel browser per restare connessa; usare Esci su dispositivi condivisi. Il backup v0.1 eventualmente già esistente non viene eliminato automaticamente.
- Microclima: la rilevazione della stanza è associata all'intervento se effettuata nelle 24 ore precedenti. L'algoritmo adattivo è quello sperimentale v0.1: non usa ancora il microclima come predittore. Suggerisce un controllo, non un'irrigazione automatica. Nessuna notifica, sensore o previsione climatica automatica.
- L'archivio è strutturato come un unico documento JSON (limite 5 MB) per una sola famiglia, non come gestionale multi-tenant. Nessuna sincronizzazione in background o offline. Eseguire backup regolari.
- I QR contengono l'URL e l'identificativo pianta, non dati privati. Occorre l'accesso familiare per leggere la scheda.

## Verifiche prima dell'uso
Prima di inserire dati reali: provare due browser con account diversi, aggiungere una pianta, verificare che compaia nell'altro, registrare una rilevazione e verificare autore e persistenza. Provare accesso senza account e con account non autorizzato: nessun dato deve apparire. Verificare RLS/permessi sul progetto effettivo. Testare anche la scansione fisica dei QR da iPhone.

QR Code for JavaScript, Copyright (c) 2009 Kazuhiko Arase, MIT license. The bundled source retains its original notices.

## Libreria botanica (v0.2.1)

- La libreria contiene 13 profili colturali iniziali in `catalog.js`, con nomi comuni, scientifici, termini di ricerca, livello tassonomico, criteri di irrigazione, luce, temperatura, umidità, substrato, fertilizzazione e fonti. I dati non documentati sono lasciati da verificare. Testi originali di sintesi, non copie delle schede esterne.
- Cerca nella sezione Libreria, apri un profilo e aggiungi una pianta; oppure in Nuova/Modifica pianta cerca e seleziona un profilo. Le specie non disponibili restano inseribili manualmente. Le guide riferite a un genere/gruppo sono indicate come tali.
- Il profilo è associato in modo esplicito tramite `catalogId` e si possono salvare `careNotes` individuali. Cambiare il nome scientifico manualmente scollega il profilo per evitare attribuzioni errate. ID/QR, registri e archivio JSON v1 rimangono invariati; nessuna migrazione SQL.
- Il catalogo è un file statico, non interroga automaticamente database esterni e non riconosce le foto. Nuovi profili si aggiungono con future revisioni in `catalog.js`. Il primo algoritmo adattativo della v0.2 non viene modificato; il campo qualitativo `waterClass` è una base da validare per il successivo sviluppo, non impone scadenze.
- Aggiornare la cache Service Worker quando varia il catalogo o il codice e testare ricerca, associazione, aggiornamento di una pianta v0.2 e gestione manuale prima di pubblicare.
