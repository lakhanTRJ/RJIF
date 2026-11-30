CREATE TABLE service_booths (
 code VARCHAR(20) PRIMARY KEY,
 event_year SMALLINT UNSIGNED NOT NULL DEFAULT 2027,
 tier VARCHAR(20) NOT NULL,
 allocation_name VARCHAR(255) NULL,
 status VARCHAR(30) NOT NULL DEFAULT 'available',
 active_booking_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE service_bookings (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 idempotency_key VARCHAR(64) NOT NULL UNIQUE,
 request_hash CHAR(64) NOT NULL,
 booth_code VARCHAR(20) NOT NULL,
 event_year SMALLINT UNSIGNED NOT NULL DEFAULT 2027,
 company VARCHAR(255) NOT NULL,
 full_name VARCHAR(255) NOT NULL,
 email VARCHAR(255) NOT NULL,
 phone VARCHAR(40) NOT NULL,
 gstin VARCHAR(15) NOT NULL,
 addons JSON NOT NULL,
 subtotal_paise BIGINT UNSIGNED NOT NULL,
 tax_paise BIGINT UNSIGNED NOT NULL,
 total_paise BIGINT UNSIGNED NOT NULL,
 currency CHAR(3) NOT NULL DEFAULT 'INR',
 payment_method VARCHAR(20) NOT NULL,
 status VARCHAR(30) NOT NULL,
 razorpay_key_id VARCHAR(100) NULL,
 provider_order_id VARCHAR(100) NULL UNIQUE,
 provider_payment_id VARCHAR(100) NULL UNIQUE,
 payment_reference VARCHAR(255) NULL,
 paid_at TIMESTAMP NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_service_booth FOREIGN KEY (booth_code) REFERENCES service_booths(code),
 INDEX idx_service_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE service_submissions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 company VARCHAR(255) NOT NULL,
 full_name VARCHAR(255) NOT NULL,
 email VARCHAR(255) NOT NULL,
 phone VARCHAR(40) NOT NULL,
 gstin VARCHAR(15) NOT NULL,
 booth_code VARCHAR(20) NOT NULL,
 details JSON NOT NULL,
 files JSON NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_submission_service_booth FOREIGN KEY (booth_code) REFERENCES service_booths(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-1','green','Inverness','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-2','green','IRYS','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-3','green','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-4','green','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-5','blue','Tanika Tech','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-6','blue','Jewel Casa','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-7','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-8','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-9','blue','Aczet','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-10','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-11','blue','IIG','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-12','blue','Ashlyn','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-13','green','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-14','green','Alpha ERP','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-15','green','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-16','green','Studex','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-17','blue','V-Designs','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-18','blue','Casadevall','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-19','blue','Casadevall','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-20','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-21','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-22','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-23','blue','Atmosphere','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-24','blue','Atmosphere','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-25','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-26','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-27','blue','','available');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-28','blue','Swakrit Design','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-29','blue','Swakrit Design','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('BR-30','blue','V-Designs','booked');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-1','purple','','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-2','purple','','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-3','orange','IAGES','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-4','purple','','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-5','purple','','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-6','purple','','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-7','orange','De Beers','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-8','orange','World Gold Council','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-9','orange','GIA','sponsor');
INSERT INTO service_booths (code,tier,allocation_name,status) VALUES ('PF-10','orange','','sponsor');
