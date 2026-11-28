Pod::Spec.new do |s|
  s.name = 'BusyCalendar'
  s.version = '1.0.0'
  s.summary = 'Reads only busy times from the phone calendar.'
  s.license = 'UNLICENSED'
  s.homepage = 'https://github.com/Learning-Development667/When-s_the_party'
  s.author = 'Mark 1 Apps Ltd'
  s.source = { :git => 'https://github.com/Learning-Development667/When-s_the_party.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.{swift,h,m}'
  s.ios.deployment_target = '15.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.9'
end
