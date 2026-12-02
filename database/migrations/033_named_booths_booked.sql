UPDATE service_booths SET status='booked' WHERE active_booking_id IS NULL AND allocation_name IS NOT NULL AND CHAR_LENGTH(TRIM(allocation_name)) > 0;
