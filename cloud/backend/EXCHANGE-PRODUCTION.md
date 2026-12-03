# RHTFLOW Produktionsposteingang

Der Import liest ausschließlich den normalen Posteingang von `ticket@rht.tirol`. Das TESTSYSTEM und seine Daten bleiben getrennt. RHTFLOW importiert den Absender, Empfangszeit, Betreff und Klartext neuer Nachrichten als Vorschläge, keine E-Mail-Anhänge. Ohne manuelles Speichern entsteht kein Ticket. Verwerfen betrifft nur den Vorschlag in RHTFLOW. Der Importer verschickt, verschiebt, löscht und markiert keine Nachrichten.

## Reihenfolge

1. Dedizierte Microsoft-Entra-App für Produktion. In Exchange Application RBAC ausschließlich `Application Mail.Read` für das Ticketpostfach zuweisen. Keine mandantenweiten Mail-Rechte in Entra ergänzen; sie wirken additiv. Den Zugriff auf das Ticketpostfach und die Verweigerung für ein anderes Postfach in Exchange prüfen.
2. Im Supabase-Produktivprojekt `EXCHANGE_TENANT_ID`, `EXCHANGE_CLIENT_ID` und `EXCHANGE_CLIENT_SECRET` unter Edge Function Secrets setzen. Den Secret-Wert nicht im Git-Repository oder im Frontend speichern.
3. `cloud/backend/enterprise-exchange-inbox.sql` als eine Datenbankmigration aus diesem Stand anwenden. `rhtflow-exchange-sync` aus `supabase/functions/` im Produktivprojekt mit aktiviertem JWT-Gateway deployen. TEST nicht ändern.
4. Der Import ist nach der Migration deaktiviert. Zur Freischaltung setzt der Release-Betreiber in der internen Datenbanktabelle `tp_private.exchange_launch` einmalig `import_from` auf den Freischaltzeitpunkt und `enabled=true`. Der Abruf bleibt ohne einen gültigen Startzeitpunkt aus. Nur ab diesem Zeitpunkt eingegangene Nachrichten werden als Vorschlag gespeichert.
5. Über die Produktiv-App mit einem aktiven Konto und frischer MFA zuerst manuell abrufen. Eine bekannte Beispielmail ohne personenbezogene Inhalte verwenden; Vorschau und Firmenvorschlag prüfen, zweites Abrufen darf kein Duplikat erzeugen. Falls ein historischer Posteingang viele Seiten hat, können in Folgeabrufen weitere Seiten abgearbeitet werden. Optionalen Hintergrundabruf erst nach erfolgreicher Erstprüfung konfigurieren; kein Zeitplan ist Bestandteil dieser Migration.
6. Bei Störungen `enabled=false` in `tp_private.exchange_launch` setzen; den einmal gewählten Startzeitpunkt beibehalten. Das beendet neue Abrufe, ohne bestehende Tickets oder Outlook-Nachrichten zu verändern. Manuelles Ausblenden des Menüpunkts wirkt nur auf die persönliche Navigation, nicht auf den Zugriff anderer Benutzer.

[Microsoft Exchange Application RBAC](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac) · [Microsoft Graph Delta je Nachrichtenordner](https://learn.microsoft.com/en-us/graph/delta-query-messages) · [Supabase Function Secrets](https://supabase.com/docs/guides/functions/secrets)
