"""Sample Vehicle Data Global replies in the shape of their API docs, one per package, for the tests and
for trying the dealer kit without paid lookups. All made up: no real cars or people."""


def reply(results, code=0, message="Success", cost=0.15, balance=42.5, **bill):
    return {"RequestInformation": {}, "ResponseInformation": {
        "StatusCode": code, "StatusMessage": message, "IsSuccessStatusCode": code in (0, 1)},
        "BillingInformation": {"AccountType": 1, "AccountBalance": balance, "TransactionCost": cost,
                               "BillingResult": 0, "BillingResultMessage": "Success", "RefundAmount": None, **bill},
        "Results": results}


OK = {"StatusCode": 0, "StatusMessage": "Success", "DocumentVersion": 1}

VEHICLE = {**OK,
    "VehicleIdentification": {
        "Vrm": "AB12CDE", "Vin": "SECRETVIN12345678", "VinLast5": "45678", "EngineNumber": "SECRETENGINE",
        "DvlaMake": "AUDI", "DvlaModel": "A3 SPORTBACK", "DvlaBodyType": "5 DOOR HATCHBACK", "DvlaFuelType": "PETROL",
        "DateFirstRegisteredInUk": "2020-03-01T00:00:00", "DateFirstRegistered": "2020-03-01T00:00:00",
        "YearOfManufacture": 2020, "VehicleUsedBeforeFirstRegistration": False},
    "VehicleStatus": {
        "IsImported": False, "IsImportedFromNi": False, "IsImportedFromOutsideEu": False, "DateImported": None,
        "CertificateOfDestructionIssued": False, "IsExported": False, "IsScrapped": False, "IsUnscrapped": False,
        "DvlaCherishedTransferMarker": False,
        "VehicleExciseDutyDetails": {"DvlaCo2": 0, "DvlaCo2Band": "A", "VedRate": {
            "FirstYear": {"SixMonths": None, "TwelveMonths": 10}, "PremiumVehicle": {"TwelveMonths": 620},
            "Standard": {"SixMonths": 107.25, "TwelveMonths": 195}}}},
    "VehicleHistory": {
        "ColourDetails": {"CurrentColour": "GREY", "NumberOfColourChanges": 0, "OriginalColour": "GREY"},
        "KeeperChangeList": [{"NumberOfPreviousKeepers": 1, "KeeperStartDate": "2022-05-01T00:00:00"}],
        "PlateChangeList": [], "V5cCertificateList": [{"IssueDate": "2022-05-04T00:00:00"}]},
    "DvlaTechnicalDetails": {"NumberOfSeats": 5, "EngineCapacityCc": 1498, "MaxNetPowerKw": 110}}

MODEL = {**OK,
    "ModelIdentification": {"Make": "Audi", "Range": "A3", "Model": "A3 Sportback", "ModelVariant": "35 TFSI S Line"},
    "AdditionalInformation": {"VehicleWarrantyInformation": {"ManufacturerWarrantyMiles": 60000,
                                                             "ManufacturerWarrantyMonths": 36}},
    "BodyDetails": {"BodyStyle": "Hatchback", "NumberOfDoors": 5, "NumberOfSeats": 5},
    "Powertrain": {"PowertrainType": "ICE", "FuelType": "Petrol", "IceDetails": {"EngineCapacityCc": 1498},
                   "EvDetails": None,
                   "Transmission": {"TransmissionType": "Automatic", "NumberOfGears": 7, "DriveType": "FWD"}},
    "Safety": {"EuroNcap": {"NcapStarRating": 5}},
    "Emissions": {"EuroStatus": "6d", "ManufacturerCo2": 122},
    "Performance": {"Power": {"Bhp": 148, "Kw": 110}, "FuelEconomy": {"CombinedMpg": 52.3}}}

MOT = {**OK, "Vrm": "AB12CDE", "MotDueDate": "2027-02-27T00:00:00", "Make": "AUDI", "Model": "A3",
       "FuelType": "Petrol", "Colour": "Grey", "FirstUsedDate": "2020-03-01T00:00:00",
       "MotTestDetailsList": [
           {"TestDate": "2026-02-28T10:00:00", "TestPassed": True, "ExpiryDate": "2027-02-27T00:00:00",
            "OdometerReading": "41000", "OdometerUnit": "Miles",
            "AnnotationList": [{"Type": "Advisory", "Text": "Nearside front tyre worn close to legal limit",
                                "IsDangerous": False}]},
           {"TestDate": "2025-02-27T10:00:00", "TestPassed": False, "ExpiryDate": None,
            "OdometerReading": "43000", "OdometerUnit": "mi",
            "AnnotationList": [{"Type": "Major", "Text": "Headlamp aim too high", "IsDangerous": False}]},
           {"TestDate": "2024-02-27T10:00:00", "TestPassed": True, "ExpiryDate": "2025-02-26T00:00:00",
            "OdometerReading": "30000", "OdometerUnit": "Kilometers", "AnnotationList": None}]}


def _item(name, fitment="Standard", price=None, contents=None):
    return {"Type": "Item", "Fitment": fitment, "Category": "Equipment", "Name": name, "Description": "",
            "Price": price, "PackageContentList": contents or []}


SPEC = reply({"SpecAndOptionsDetails": {**OK, "Make": "AUDI", "Model": "A4 AVANT", "YearOfManufacture": "2021",
    "FactoryEquipmentList": [
        _item("DAB Radio - Digital Audio Broadcasting"), _item("Apple CarPlay and Android Auto"),
        _item("Heated front seats", "Option", 375), _item("18in alloy wheels"),
        _item("Panoramic glass sunroof", "Optional", 1250), _item("Alloy wheels 19in"),
        _item("Parking pack", "Option", 900, [{"Description": "Rear view camera"}])]}}, cost=0.2)

VALUATION = reply({"ValuationDetails": {**OK,
    "ValuationTime": "2026-05-06T10:00:00", "ValuationMileage": 42000, "ValuationBook": "Direct",
    "VehicleDescription": "Audi A3 Sportback 35 TFSI S Line", "DateOfFirstRegistration": "2020-03-01",
    "ValuationFigures": {"OnTheRoad": 30335, "DealerForecourt": 16250, "TradeRetail": 15400, "PrivateClean": 14900,
                         "PrivateAverage": 14300, "PartExchange": 13600, "Auction": 13100, "TradeAverage": 13250,
                         "TradePoor": 12100}}}, cost=0.2)

CHECK = reply({"VehicleCodes": {"Uvc": "x"}, "VehicleDetails": VEHICLE, "ModelDetails": MODEL})
MOT_REPLY = reply({"MotHistoryDetails": MOT}, cost=0.06, balance=42.44)

GOOD_MOT = {**MOT, "MotTestDetailsList": [MOT["MotTestDetailsList"][0], MOT["MotTestDetailsList"][2]]}
HISTORY = reply({
    "VehicleDetails": VEHICLE, "ModelDetails": MODEL, "MotHistoryDetails": GOOD_MOT,
    "PncDetails": {**OK, "IsStolen": False, "DateReportedStolen": None},
    "MiaftrDetails": {**OK, "WriteOffRecordList": []},
    "FinanceDetails": {**OK, "FinanceRecordList": []},
    "MileageCheckDetails": {**OK, "MileageAnomalyDetected": False, "MileageResultList": [
        {"Mileage": 41000, "DateRecorded": "2026-02-28T00:00:00", "InSequence": True, "DataSource": "MOT"}]}}, cost=2)

BAD_HISTORY = reply({
    "VehicleDetails": VEHICLE, "ModelDetails": MODEL,
    "PncDetails": {"StatusCode": 10, "StatusMessage": "ThirdPartyFailure", "IsStolen": False},
    "MiaftrDetails": {**OK, "WriteOffRecordList": [
        {"Category": "S", "LossType": "Accident", "LossDate": "2023-01-05T00:00:00", "InsurerName": "Sample Insurer",
         "DateRemoved": "2023-06-01T00:00:00"}]},
    "FinanceDetails": {**OK, "FinanceRecordList": [
        {"FinanceCompany": "Sample Finance", "AgreementType": "Hire purchase", "AgreementTerm": 48,
         "AgreementDate": "2024-02-01T00:00:00", "AgreementNumber": "T-1", "ContactNumber": "0000"}]},
    "MileageCheckDetails": {"StatusCode": 2, "StatusMessage": "NoResultsFound"}}, code=1, cost=2, balance=3.1)

def _axle(size, psi):
    return {"Tyre": {"SizeDescription": size, "LoadIndex": 91, "SpeedIndex": "W", "IsRunFlat": False, "Pressure": {
                "TyrePressure": {"Bar": round(psi / 14.5, 1), "Psi": psi},
                "TyrePressureLaden": {"Bar": 2.9, "Psi": 42}}},
            "Rim": {"SizeDescription": "7.5J x 17", "OffsetMm": 51}}


def _fit(size, standard):
    return {"Vehicle": {"ModelName": "A3", "Year": 2020}, "IsStandardFitmentForVehicle": standard,
            "Front": _axle(size, 36), "Rear": _axle(size, 33), "Hub": {"CenterBoreMm": 57.1, "Pcd": "5x112"},
            "Fixing": {"ThreadType": "M14 x 1.5", "HeadSizeMm": 17, "BoltLengthMm": 27, "TorqueNm": 120}}


TYRES = reply({"TyreDetails": {**OK, "TyreDetailsList": [_fit("225/40 R18", False), _fit("225/45 R17", True)]}}, cost=0.09)
BATTERY = reply({"BatteryDetails": {**OK, "StarterBatteryList": [
    {"BatteryCode": "027 AGM", "StartStopCompatible": True, "Make": "AUDI", "Model": "A3", "StartYear": 2020,
     "EndYear": None},
    {"BatteryCode": "096", "StartStopCompatible": False, "Make": "AUDI", "Model": "A3", "StartYear": 2020,
     "EndYear": 2024}]}}, cost=0.05)


def _address(premises, organisation=None):
    return {"Udprn": 1, "SummaryAddress": f"{premises} Sample Street, Sampletown", "FormattedAddressLines": {
        "Organisation": organisation, "Premises": premises, "Street": "Sample Street", "Locality": "",
        "PostTown": "SAMPLETOWN", "County": None, "Postcode": "ZZ1 1ZZ"}}


ADDRESSES = reply({"AddressDetails": {**OK, "Postcode": "ZZ1 1ZZ", "AddressList": [
    _address("1"), _address("2", "Sample Garage Ltd")], "LicenseNotice": "PAF"}}, cost=0.04)

PACKAGES = {"VehicleDetails": CHECK, "MotHistoryDetails": MOT_REPLY, "SpecAndOptionsDetails": SPEC,
            "ValuationDetails": VALUATION, "VDICheck": HISTORY, "TyreDetails": TYRES, "BatteryDetails": BATTERY,
            "AddressDetails": ADDRESSES}


def error(code, message="Error"):
    return {"ResponseInformation": {"StatusCode": code, "StatusMessage": message, "IsSuccessStatusCode": False},
            "BillingInformation": {"AccountType": 1, "BillingResult": 0, "TransactionCost": 0}, "Results": None}
