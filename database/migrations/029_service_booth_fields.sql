ALTER TABLE service_booths
 ADD COLUMN booth_name VARCHAR(255) NULL,
 ADD COLUMN price_paise BIGINT UNSIGNED NULL,
 ADD COLUMN type_name VARCHAR(255) NULL,
 ADD COLUMN size_text VARCHAR(255) NULL,
 ADD COLUMN includes_text TEXT NULL;
UPDATE service_booths SET booth_name=CONCAT('Booth ',code),
 price_paise=CASE tier WHEN 'blue' THEN 7500000 WHEN 'green' THEN 15000000 ELSE NULL END,
 type_name=CASE tier WHEN 'blue' THEN '6 ft booth' WHEN 'green' THEN '8 ft booth' WHEN 'orange' THEN 'Sponsor booth' ELSE 'Associate Sponsor booth' END,
 size_text=CASE tier WHEN 'green' THEN '8 ft × 6 ft' WHEN 'orange' THEN '8 ft wide' ELSE '6 ft × 6 ft' END,
 includes_text=CASE WHEN tier IN ('orange','purple') THEN 'As per sponsorship package' ELSE 'Standard setup and branded backdrop · One table and two chairs · Two exhibitor passes' END;
