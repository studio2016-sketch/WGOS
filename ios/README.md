# WGOS iOS verification

The WGOS scheme targets iOS 17 and later. The regular app connects to the configured HTTPS host. The fixture variant uses only the simulator loopback address. It requires both the simulator target and the WGOS_UI_TEST compilation condition.

## Run the owner walkthrough

From this directory, run `xcodegen generate`, then run `python3 simulator_fixture.py` in a separate terminal. Choose an available iPhone simulator from `xcrun simctl list devices available`. Substitute its identifier for DEVICE_ID below.

```sh
xcodebuild -project WGOS.xcodeproj -scheme WGOS -configuration Debug \
  -destination "platform=iOS Simulator,id=DEVICE_ID" -parallel-testing-enabled NO \
  'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) WGOS_UI_TEST' \
  -only-testing:WGOSUITests/OwnerWalkthrough test
```

The test requires the WGOS Fixture title before typing synthetic input. It checks the two business reports, question responses, clearing the previous answer and returning to sign-in. The stub accepts only synthetic login, report, local ASK and logout requests. No review grants are available. Stop the fixture when finished.

## Run the portable client check

On Linux, start the same fixture and run the following commands in a separate terminal.

```sh
swiftc WGOS/Client.swift SimulatorClientCheck.swift -o /tmp/wgos-client-check
/tmp/wgos-client-check
```

These checks do not validate real provider sessions, physical devices, signing or distribution.
