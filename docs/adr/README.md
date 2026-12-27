# Architekturentscheidungen

Eine Entscheidung bekommt ein ADR, wenn sie mehrere Module berührt, vom
Konzept abweicht oder später teuer zurückzunehmen wäre. Alles andere gehört
als Kommentar an die betroffene Stelle.

Aufbau: Kontext, Optionen, Entscheidung, Konsequenzen. Der Wert liegt in den
Optionen und den Konsequenzen — wer nur die Entscheidung festhält, hat eine
Notiz geschrieben, kein ADR.

Dateiname `NNNN-kurzer-titel.md`, fortlaufend nummeriert. Ein ADR wird nicht
umgeschrieben, wenn es überholt ist; es bekommt den Stand `abgelöst` und
verweist auf den Nachfolger.

| Nr. | Entscheidung | Stand |
|---|---|---|
| [0001](0001-pdf-bibliothek.md) | PDF-Bibliothek: pdfjs-dist statt pdfium | angenommen |
| [0002](0002-workflow-modell.md) | Workflow-Modell: Blockstruktur, Bedingungen, Delegation | angenommen |
| [0003](0003-erkennung.md) | Erkennung: strukturierte Rechnung zuerst, Modell nur auf Ansage | angenommen |
| [0004](0004-anmeldung.md) | Anmeldung über Entra ID, Sitzung in Postgres | angenommen |
| [0005](0005-linter.md) | Linter mit Typwissen, dafür TypeScript 6 | angenommen |
| [0006](0006-objektsperre.md) | Object Lock schützt Fassungen, nicht Schlüssel | angenommen |
| [0007](0007-betriebsumgebung.md) | Betriebsumgebung: ein Server, ein Image, zwei Prozesse | angenommen |
| [0008](0008-stempel-verschieben.md) | Stempel verschieben: Herkunft bleibt das Ereignis, Lage wird frei | angenommen |
| [0009](0009-stempel-platzieren.md) | Stempel platzieren, bevor er gilt: die Lage steht am Ereignis | angenommen |
| [0010](0010-realesos-einbindung.md) | Einbindung in RealesOS: Gegenüberstellung der Vorschrift mit dem DMS, drei Wege | angenommen, Schritte 3–5 angepasst durch 0012 |
| [0011](0011-dauerakte.md) | Dauerakte als Belegart mit Ablegestufe, nicht als Merkmal und nicht als Modul | angenommen |
| [0012](0012-anbindung-hausverwaltung.md) | Anbindung an Hausverwaltungssysteme (Remas, RealesOS): eigene Anwendung mit Adapter je System, kein Modul | angenommen |
| [0013](0013-stempelrechte.md) | Stempelrechte: eine Tabelle, geschichtet (Rolle, Gruppe, Objektzuständige, Spezialgebiet; Ablage, Belegart, Ordnungsgruppe, Objekt), Rückfall auf den Träger, Trigger als Grenze, datierte Zeilen | angenommen |

> Dieses Verzeichnis wird von `npm run docs:check` geprüft: Jedes ADR im
> Ordner muss hier stehen.
