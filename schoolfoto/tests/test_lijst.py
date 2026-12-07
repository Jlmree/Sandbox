"""Leerlingenlijsten in allerlei vormen."""
import openpyxl
import pytest

import kern


def xlsx(pad, rijen, blad2=None):
    wb = openpyxl.Workbook()
    ws = wb.active
    for r in rijen:
        ws.append(r)
    if blad2:
        ws2 = wb.create_sheet("Anders")
        for r in blad2:
            ws2.append(r)
    wb.save(pad)
    return pad


def test_standaard(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Leerlingnummer", "Voornaam", "Tussenvoegsel", "Achternaam", "Klas"],
        [1001, "Jan", None, "Jansen", "Groep 3"],
        [1002, "Emma", "de", "Vries", "Groep 3"]]))
    assert [(l.id, l.volledige_naam, l.klas) for l in ll] == [
        ("1001", "Jan Jansen", "Groep 3"), ("1002", "Emma de Vries", "Groep 3")]


def test_koprij_niet_bovenaan_en_lege_rijen(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Export ParnasSys 01-09-2026"], [], ["  ROEPNAAM ", "Achternaam", "Groep", "Geboortedatum"],
        ["Jan", "Jansen", "8", "2014-03-01"], [None, None, None, None], ["Piet", "Pieters", 8, None]]))
    assert [(l.voornaam, l.klas) for l in ll] == [("Jan", "8"), ("Piet", "8")]
    assert ll[0].extra == {"Geboortedatum": "2014-03-01"}


def test_alleen_naam_kolom(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Naam", "Klas"], ["Jansen, Piet", "5"], ["Anouk van der Berg", "5"], ["Berg, Anouk van der", "5"],
        ["Mo", "5"], ["  Lisa   Smit ", "5"]]))
    assert [(l.voornaam, l.tussenvoegsel, l.achternaam) for l in ll] == [
        ("Piet", "", "Jansen"), ("Anouk", "van der", "Berg"), ("Anouk", "van der", "Berg"),
        ("Mo", "", ""), ("Lisa", "", "Smit")]


def test_dubbele_en_ontbrekende_nummers(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Leerlingnummer", "Voornaam", "Achternaam", "Klas"],
        [5, "A", "A", "1"], [5, "B", "B", "1"], [None, "C", "C", "1"], ["12-34 x", "D", "D", "1"]]))
    ids = [l.id for l in ll]
    assert len(set(ids)) == 4
    assert "5" not in ids          # dubbel nummer: allebei een eigen code, geen gok
    assert ids[3] == "12-34x"


def test_automatische_ids_botsen_niet_met_echte(tmp_path):
    # Een echte leerling heeft toevallig nummer L0002, een ander heeft geen nummer
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Leerlingnummer", "Voornaam", "Achternaam", "Klas"],
        [None, "A", "A", "1"], ["L0002", "B", "B", "1"], [None, "C", "C", "1"]]))
    assert len({l.id for l in ll}) == 3


def test_ids_stabiel_bij_opnieuw_inlezen_zonder_nummers(tmp_path):
    rijen = [["Voornaam", "Achternaam", "Klas"], ["A", "A", "1"], ["B", "B", "1"]]
    a = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", rijen))
    b = kern.lees_leerlingenlijst(xlsx(tmp_path / "b.xlsx", rijen))
    assert [l.id for l in a] == [l.id for l in b]


def test_dubbele_naam_zelfde_klas(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Voornaam", "Achternaam", "Klas"], ["Jan", "Jansen", "3"], ["Jan", "Jansen", "3"]]))
    assert ll[0].id != ll[1].id


def test_speciale_tekens(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Voornaam", "Achternaam", "Klas"], ["Zoë", "O'Brien", "1/2A"], ["Şükrü", "Yılmaz", "Groep 4"],
        ["Łukasz", "Wójcik", "4"], ["Fatima-Zahra", "El Amrani", "4"]]))
    assert ll[1].volledige_naam == "Şükrü Yılmaz"
    assert kern.veilig("Şükrü_Yılmaz") == "Sukru_Yilmaz"
    assert kern.veilig("Łukasz Wójcik") == "Lukasz_Wojcik"
    assert kern.veilig("Søren Æbelø ß") == "Soren_Aebelo_ss"
    assert kern.veilig("O'Brien") == "OBrien"


def test_alleen_eerste_blad(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [["Naam", "Groep"], ["Jan Jansen", 1]],
                                        blad2=[["Naam", "Groep"], ["Fout", 9]]))
    assert len(ll) == 1


def test_lijst_op_tweede_blad(tmp_path):
    # Eerste blad is een voorblad: dan het eerste blad zoeken dat wel een lijst heeft
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [["Voorblad"], ["Schooljaar 2026"]],
                                        blad2=[["Naam", "Groep"], ["Jan Jansen", 1]]))
    assert len(ll) == 1


@pytest.mark.parametrize("enc,sep", [("utf-8-sig", ";"), ("cp1252", ";"), ("utf-8", ","), ("utf-8", "\t")])
def test_csv(tmp_path, enc, sep):
    p = tmp_path / "l.csv"
    p.write_bytes((sep.join(["Voornaam", "Achternaam", "Klas"]) + "\r\n" +
                   sep.join(["Zoë", "Müller", "Groep 1"]) + "\r\n").encode(enc))
    ll = kern.lees_leerlingenlijst(p)
    assert ll[0].voornaam == "Zoë" and ll[0].achternaam == "Müller"


def test_csv_met_een_kolom_naam_klas(tmp_path):
    p = tmp_path / "l.csv"
    p.write_text("Naam;Klas\n\"Jansen, Piet\";3\n", encoding="utf-8")
    assert kern.lees_leerlingenlijst(p)[0].voornaam == "Piet"


def test_geen_koprij(tmp_path):
    with pytest.raises(ValueError, match="kolommen"):
        kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [["Jan", "Jansen", "3"]]))


def test_oud_xls(tmp_path):
    p = tmp_path / "a.xls"
    p.write_bytes(b"\xd0\xcf\x11\xe0")
    with pytest.raises(ValueError, match="xlsx"):
        kern.lees_leerlingenlijst(p)


def test_lege_lijst(tmp_path):
    with pytest.raises(ValueError):
        kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [["Naam", "Klas"]]))


def test_klas_leeg(tmp_path):
    ll = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [["Naam", "Klas"], ["Jan Jansen", None]]))
    assert ll[0].klas == "Onbekend"


def test_klas_sortering():
    k = ["Groep 10", "Groep 2", "Groep 1/2B", "Groep 1/2A", "Groep 8"]
    assert sorted(k, key=kern.klas_sorteersleutel) == ["Groep 1/2A", "Groep 1/2B", "Groep 2", "Groep 8", "Groep 10"]


def test_ids_stabiel_als_er_een_kind_bijkomt(tmp_path):
    """Zonder leerlingnummers mogen de codes op al geprinte kaartjes niet verschuiven."""
    a = kern.lees_leerlingenlijst(xlsx(tmp_path / "a.xlsx", [
        ["Voornaam", "Achternaam", "Klas"], ["A", "A", "1"], ["C", "C", "1"]]))
    b = kern.lees_leerlingenlijst(xlsx(tmp_path / "b.xlsx", [
        ["Voornaam", "Achternaam", "Klas"], ["B", "B", "1"], ["A", "A", "1"], ["C", "C", "1"]]))
    ida = {l.voornaam: l.id for l in a}
    idb = {l.voornaam: l.id for l in b}
    assert ida["A"] == idb["A"] and ida["C"] == idb["C"]
