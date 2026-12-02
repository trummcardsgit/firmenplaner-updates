# RHTFLOW Changelog

## 2.2.37 – IT-Geräteverwaltung & Ticket-Service (TEST)

- IT-Geräteverwaltung mit automatisch generierten Inventarnummern ab 1000, Suche, Filtern, Status, Zuordnung und vollständiger verknüpfter Tickethistorie.
- Geräte und Tickets optional mehrfach verknüpfen; Inventarnummern anklickbar und in der Ticketsuche berücksichtigt. Eigener Menüpunkt und Season-Design-Slot.
- Private Ticket- und Kommentar-Anhänge mit Drag-and-drop, Mehrfachauswahl, Fortschritt, Dateityp/Größe, Vorschau, Download und Entfernen. ZIP und moderne Office-Dateien unterstützt; 10 MB je Datei, 10 Dateien/50 MB je Vorgang.
- Eigene Kommentare bearbeiten/löschen, Kennzeichnung bearbeiteter Kommentare und interaktive Checklisten mit separater serverseitiger Berechtigung und Konfliktschutz.
- Ticket-Push nur für initial ausgewählte Mitarbeiter bei Erstellung und Übernahme; keine eigene Übernahme, keine gewöhnlichen Änderungen/Abschluss, keine automatischen Ticket-Aufgabenerinnerungen. Push-Versuch einmalig je Ereignis und Empfänger; bei Zustellfehler verbleibt die In-App-Historie.
- Firmen: gemeinsame Bearbeitung durch aktive angemeldete Mitarbeiter mit gültiger MFA; zweiter Ansprechpartner, anklickbare Kontaktangaben, separat in Vault verschlüsseltes Telefonkennwort.
- Visitenkartenvorschau lädt die aktuelle Ausstattung bei Auswahl; Prestige-Symbol und bestehende animierte Grafikdarstellung.
- Additive TEST-Datenbankmigration und RLS-Prüfungen; vorhandene Tickets, Firmen, Spiel- und Design-Daten bleiben erhalten.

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
