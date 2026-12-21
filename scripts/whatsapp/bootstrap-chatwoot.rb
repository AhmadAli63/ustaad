# Idempotent Chatwoot bootstrap, run inside the chatwoot container (`rails runner`) by scripts/setup-whatsapp.ts.
# Creates the account + an administrator (also a SuperAdmin), finishes first-run onboarding, turns off public
# sign-up and prints the admin's API access token. Replaces the manual onboarding screen.
name     = ENV.fetch('BOOT_ACCOUNT_NAME', 'Ustaad')
email    = ENV.fetch('BOOT_ADMIN_EMAIL')
password = ENV.fetch('BOOT_ADMIN_PASSWORD')

user = User.find_by(email: email)
if user.nil?
  user = User.new(name: 'Ustaad Admin', email: email, password: password, password_confirmation: password)
  user.type = 'SuperAdmin'
  user.skip_confirmation!
  user.save!
end

account = user.accounts.first || Account.create!(name: name, locale: 'en')
AccountUser.find_or_create_by!(account: account, user: user) { |au| au.role = :administrator }

::Redis::Alfred.delete(::Redis::Alfred::CHATWOOT_INSTALLATION_ONBOARDING)
begin
  cfg = InstallationConfig.find_or_initialize_by(name: 'ENABLE_ACCOUNT_SIGNUP')
  cfg.value = 'false'
  cfg.save!
rescue StandardError => e
  warn "could not set ENABLE_ACCOUNT_SIGNUP: #{e.message}"
end

token = user.access_token || user.create_access_token
puts "CHATWOOT_ACCOUNT_ID=#{account.id}"
puts "CHATWOOT_API_TOKEN=#{token.token}"
