CREATE SQL SECURITY INVOKER VIEW ops_valid_passes AS
 SELECT ps.* FROM ops_passes ps
 JOIN ops_participants p ON p.id=ps.participant_id AND p.event_id=ps.event_id
 LEFT JOIN order_attendees oa ON oa.id=p.legacy_attendee_id
 LEFT JOIN commerce_orders o ON o.id=oa.order_id
 LEFT JOIN digital_passes dp ON dp.id=ps.legacy_pass_id
 LEFT JOIN ops_representatives r ON r.participant_id=p.id
 LEFT JOIN ops_provider_profiles pr ON pr.event_id=p.event_id AND pr.organisation_id=r.organisation_id
 WHERE ps.status='active' AND p.approval_status='approved'
 AND (p.legacy_attendee_id IS NULL OR (o.status='paid' AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved')))
 AND (ps.legacy_pass_id IS NULL OR (dp.status IN ('active','checked_in') AND BINARY dp.qr_token_hash=BINARY ps.credential_hash AND dp.attendee_id=p.legacy_attendee_id AND dp.order_id=oa.order_id))
 AND (p.category='delegate' OR (pr.approval_status='approved' OR pr.approved_details IS NOT NULL));
