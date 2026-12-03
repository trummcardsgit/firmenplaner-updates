# RHTFLOW Changelog

## 2.2.41 – Foto-Vorschau für Geräteanhänge

- Gespeicherte Gerätefotos können direkt in RHTFLOW angezeigt werden. Die Downloadfunktion bleibt vorhanden.
- Die Vorschau verwendet den vorhandenen privaten Speicher. Es werden keine bestehenden Anhänge oder Zugriffsrechte geändert.

## 2.2.40 – Geräteanhänge

- In der IT-Geräteverwaltung lassen sich beliebige Dateitypen bis 10 MB je Datei anhängen. Die Schaltflächen folgen der aktiven Season.
- Die installierte Smartphone-PWA kann direkt ein Foto aufnehmen und es als Geräteanhang vormerken.
- Eigener privater Speicher für Geräteanhänge. Firmeneditor, vorhandene Anhänge und Push-Konfiguration bleiben unverändert.

## 2.2.36 – Produktivfreigabe

- Übernahme der geprüften Ticket-Neuerungen aus 2.2.32 bis 2.2.36: direkte Checklisten, größere abgerundete Ticketfenster, Sortierung, Kommentarformatierung, Zwischenablage-Bilder, Ticket-Push mit Firma/Titel/Priorität und korrekter Produktiv-Verlinkung.
- Ebenfalls übernommen: private Season-Hintergründe bis 5 MB pro Grafik, Lösch- und Aufräumfunktionen sowie Speicheranzeige aus 2.2.28.
- Produktivdaten bleiben erhalten. Keine Übernahme von Testtickets, Testbildern, Test-Seasons, Benutzern, Zugangsdaten oder dem TEST-Push-Zeitplan. Bestehende produktive Push-Konfiguration bleibt bestehen.

## 2.2.36 – Saubere Ticketeditor-Rahmen (TEST)

- Vollständige Umrandung und gleichmäßig abgerundete Ecken des freistehenden Texteditor-Rahmens. Der bisher vom Dokumenteditor geerbte offene obere Rand ist korrigiert.
- Das Ticketfenster behält seinen abgerundeten Außenrahmen; der Scrollbereich liegt innerhalb des Formulars. Der Texteditor wächst weiterhin mit seinem Inhalt, alle Eingabefelder und Schaltflächen bleiben erreichbar.

## 2.2.35 – Screenshots aus der Zwischenablage (TEST)

- PNG/JPG/WebP mit STRG+V oder Cmd+V direkt im Ticketeditor einfügen, Vorschau und Entfernen vor dem Speichern.
- Private Ticketanhänge bei Erstellung, Bearbeitung und Kommentaren (nur mit vorhandener Upload-Berechtigung). Gespeicherte Bilder über Dateianhänge ansehen oder herunterladen. Fehlgeschlagene Uploads bleiben zum erneuten Versuch vorgemerkt.
- Bestehender 10-MB-Dateilimit, Bildformatprüfung, keine HTML-Einfügung, keine öffentlichen URLs. Maximal 10 Zwischenablagebilder bzw. 50 MB pro Vorgang.
- Korrektur des führenden Leerabsatzes beim Einfügen in einen leeren Texteditor; enthält den Auto-Wachstum-Fix aus 2.2.34.

## 2.2.34 – Ticketeditor ohne innere Scrollleiste (TEST)

- Der Ticketeditor und sein äußerer Editorrahmen wachsen automatisch mit dem Textinhalt. Keine verschachtelten Scrollleisten, kein abgeschnittener Text; bei sehr langen Beschreibungen scrollt nur der gesamte Dialog.
- Desktop-, Tablet- und Smartphone-Layout sowie bestehende Formatierungsfunktionen bleiben erhalten.

## 2.2.33 – Ticket Experience (TEST)

- Ticket-Erstellung und -Bearbeitung: breiter responsiver Dialog, zweispaltige Metadaten auf Desktop/Tablet, größerer Texteditor; einspaltig auf kleinen Geräten.
- Ticketübersicht: Sortierung nach Erstellungsdatum (neu/alt) und Priorität (hoch/niedrig), sofortige Anwendung, Speicherung über persönliche Filter.
- Kommentare: Erhalt von Zeilenumbrüchen, Leerzeilen, Absätzen, Einrückungen, Listen und unterstützten Formatierungen. Bestehende gespeicherte Texte bleiben unverändert und werden sicher gerendert.
- Ticket-Push: Firmenname, Titel und farbige Prioritätskennzeichnung statt sichtbarer Ticketnummer; alle Ticket-Ereignisse und verknüpfte Aufgabenerinnerungen; sichere Weiterleitung zur jeweiligen App-Umgebung.
- TEST-Datenbank: additive Sortierpräferenz, unveränderte Kommentartexte, bestehende Push-Test-Ratenbegrenzung aus der Repository-Baseline.
- TEST-Push-Dienst: korrigierte TEST-URL und minütlicher Dispatch bei vorhandener Push-Konfiguration und registrierten Geräten.
- Deployment: TEST-only. Produktivsystem unverändert.

## 2.2.32 – Inline-Checklisten (TEST)

- Checkboxen direkt auf Ticketkarten setzen und entfernen, mit automatischer Speicherung und Schutz vor parallelen Überschreibungen.

## 2.2.38 – Produktion
- Größere Ticket-, Aufgaben-, Notiz- und Gerätefenster; formatierbare Aufgaben und Notizen.
- IT-Geräte mit Inventarnummer und Ticketverknüpfungen, kompakte Gerätesymbole und saisonabhängige Ticketaktionen, Kommentarwerkzeuge und Dateianhänge.
- Die Änderungen am Firmenformular, an Telefonkennwörtern und am Push-Versand bleiben außerhalb dieses Releases.

## 2.2.39 – Produktion
- Gemeinsame Firmenanlage und -bearbeitung für aktive Mitglieder; Löschen weiterhin nur durch Admins.
- Zwei Ansprechpartner mit Mail und Telefon, optionales Telefonkennwort im privaten Vault.
- Saisonfarbener Bearbeiten-Stift; allgemeiner „Neuer Eintrag“-Button auf der Firmenseite entfernt.
